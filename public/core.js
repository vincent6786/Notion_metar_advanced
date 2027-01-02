
        // ================================================================
        // MAP TILES — the CARTO and Esri keys live ONLY in the Vercel env vars CARTO_TILE_KEY and ESRI_API_KEY
        // and are served by /api/map-config (repo is public; never hardcode them here).
        // Base map: CARTO dark; without it Esri dark gray (keyed); without either, the last saved config (any age);
        // else no base tiles (pins still show). 5.63.3: the keyless Esri fallback is gone (Esri's terms require a
        // key or subscription when its basemaps are used from Leaflet).
        // Shared by the dashboard map (app.js) and great-circle map (tools-extension.js)
        // ================================================================
        const CARTO_TILE_OPTS = { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors &copy; CARTO' };
        const ESRI_STATIC = 'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/';
        const ESRI_IMAGERY = 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';   // 5.63.4: keyed, 256 px
        const ESRI_POWERED = 'Powered by <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>';
        // Esri static tiles are 512 px: on 2x+ screens drawn at 256 px (sharp), else at 512 px one level down.
        function esriTileOpts(dpr, o) {
            return Object.assign(dpr >= 1.5 ? { tileSize: 256 } : { tileSize: 512, zoomOffset: -1, minZoom: 1 }, o);
        }
        const ESRI_DARK_OPTS = () => esriTileOpts(window.devicePixelRatio || 1,
            { maxZoom: 18, attribution: ESRI_POWERED + ' | Esri, TomTom, Garmin, FAO, NOAA, USGS, &copy; OpenStreetMap contributors, and the GIS User Community' });
        let _tileCfgPromise = null;
        let _mapEsri = null;   // { imagery, dark } keyed tile URLs from /api/map-config, or null
        function mapEsriUrl(style) { return (_mapEsri && _mapEsri[style]) || null; }
        function _esriFrom(e) {
            if (!e || typeof e !== 'object') return null;
            const tok = /\?token=[A-Za-z0-9._~!*'()%-]+$/;
            const okDark = u => typeof u === 'string' && u.startsWith(ESRI_STATIC + 'dark-gray/static/tile/{z}/{y}/{x}?') && tok.test(u);
            const okImg = u => typeof u === 'string' && u.startsWith(ESRI_IMAGERY + '?') && tok.test(u);
            return okImg(e.imagery) && okDark(e.dark) ? { imagery: e.imagery, dark: e.dark } : null;
        }
        function _tileCfgFromUrl(url) {
            return (typeof url === 'string' && url.startsWith('https://basemaps.cartocdn.com/'))
                ? { url, opts: CARTO_TILE_OPTS } : null;
        }
        // Saved {url, esri, ts} -> base layer config (CARTO, else Esri dark), or null
        function _tileCfgPick(c) {
            const e = _esriFrom(c && c.esri);
            return _tileCfgFromUrl(c && c.url) || (e ? { url: e.dark, opts: ESRI_DARK_OPTS() } : null);
        }

        // Resolves to {url, opts} or null. Cached in localStorage (24 h; 1 h while no Esri key is set, so a key added
        // in Vercel reaches users soon) so maps open instantly/offline.
        function getMapTileConfig() {
            if (_tileCfgPromise) return _tileCfgPromise;
            _tileCfgPromise = (async () => {
                let saved = null;
                try { saved = JSON.parse(localStorage.getItem('efb_tile_cfg') || 'null'); } catch (e) {}
                if (saved && 'esri' in saved) {
                    const cfg = _tileCfgPick(saved), e = _esriFrom(saved.esri);
                    // 5.63.5: an Esri entry in an older format (5.63.3's static imagery URL) is refetched at once
                    const ttl = e ? 86400000 : (saved.esri ? 0 : 3600000);
                    if (cfg && Date.now() - saved.ts < ttl) { _mapEsri = e; return cfg; }
                }
                try {
                    const headers = {};
                    const code = localStorage.getItem('efb_access_code');
                    if (code) headers['x-access-code'] = code;
                    const res = await fetch('/api/map-config', { headers, cache: 'no-store' });
                    if (res.ok) {
                        const data = await res.json();
                        const c = { url: _tileCfgFromUrl(data && data.tileUrl) ? data.tileUrl : null, esri: _esriFrom(data && data.esri), ts: Date.now() };
                        const cfg = _tileCfgPick(c);
                        if (cfg) {
                            _mapEsri = c.esri;
                            try { localStorage.setItem('efb_tile_cfg', JSON.stringify(c)); } catch (e) {}
                            return cfg;
                        }
                    }
                } catch (e) {}
                const stale = saved && _tileCfgPick(saved);   // offline or server trouble: the last good config, any age
                if (stale) { _mapEsri = _esriFrom(saved.esri); return stale; }
                return null;
            })();
            return _tileCfgPromise;
        }

        // Adds the base tile layer to a Leaflet map once the config resolves.
        // Resolves to the layer (also kept as map._efbBase so the dashboard map style can hide it under satellite).
        function addBaseTiles(map) {
            return getMapTileConfig().then(cfg => {
                if (!cfg) return null;   // no base map available: the map still shows its pins and overlays
                // the class lets a theme tint the default map, never a chart or satellite pictures
                try { const l = L.tileLayer(cfg.url, Object.assign({ className: 'efb-base' }, cfg.opts)).addTo(map); map._efbBase = l; return l; } catch (e) { console.warn('[Map] tile layer failed', e); return null; }
            });
        }

        // ================================================================
        // WHAT'S NEW SYSTEM
        // ================================================================
        // Release data lives in releases.js (window.RELEASES, newest first).
        const WHATS_NEW = {
            version: window.APP_VERSION || '5.73.0',  // ← set once in index.html
            title: 'METAR GO — v5.73.0'
        };

        // ── How-to guide texts (static, one place) ─────────────────────────
        // Used by the small "?" sheets (openGuide) AND the matching Help entries
        // (renderHelpGuides fills every [data-guide] element), so they cannot drift.
        // bullets = shown in the sheet and in Help; more = extra lines for Help only.
        const GUIDES = {
            map: {
                title: 'How to read the map',
                help: 'helpMapForecast',
                bullets: [
                    'Each pin is one airport. <b>Green</b> = VFR, <b>blue</b> = MVFR, <b>red</b> = IFR, <b>purple</b> = LIFR.',
                    'Tap <b>⏱ Forecast</b> and slide forward in <b>30-minute steps</b>, up to <b>+12 h</b>. Times are Zulu (UTC). <b>NOW</b> shows the latest METAR; later steps use the TAF.',
                    '<b>Solid pin</b> = from a METAR or TAF. <b>Grey pin</b> = no data for that time.',
                    '<b>Faded pin, dashed edge, M</b> = no TAF covers that time, so it is a computer-model estimate.',
                    '<b>Ring and T</b> = a TEMPO or PROB group could make it worse for a while.',
                    'Tap a pin for details. Tap <b>⏱ Forecast</b> again to close and return to NOW. Advisory only.',
                    '<b>◫ Layers</b>: <b>Map style</b> (Default, Satellite, or the FAA VFR sectional or IFR low chart, which show over the US once you zoom in), <b>SIGMET / AIRMET</b> areas (solid = SIGMET worldwide, dashed = US G-AIRMET; they follow the Forecast slider) and <b>all weather stations</b> as small dots in their METAR colour (zoom in to see them). Tap a dot for its METAR. Tap an area for its details: valid time and time left, levels, movement and trend, FIR, size, which of your airports are inside, and the original text; where areas overlap, all of them are listed. <b>TFRs (US)</b> (red; dashed = starts later) and <b>PIREPs (US)</b> (pilot reports) can be tapped too, and the Route briefing lists the ones on your route.',
                    '<b>Moving streaks</b> = the reported wind, for a few seconds after the map opens or is moved. They drift the way it blows; longer and faster = stronger. Switch: <b>◫ Layers → Wind</b>.'
                ],
                more: [
                    'The slider adds no extra data cost: it re-uses the TAFs already on your device. At most one small model request is made for airports without a TAF, and METARs are never re-fetched.',
                    'The 📍 button on the map centres on your phone\'s GPS position.',
                    'The wind streaks are drawn from the METARs already on your device, at the airport itself: nothing is estimated for the land between. None where the wind is calm, variable or older than 3 hours, over the FAA charts, while the Forecast slider or a route is in use, or with Reduce Motion.',
                    'SIGMETs, G-AIRMETs and the station dots come from aviationweather.gov (NOAA Aviation Weather Center) through our server, refreshed every 5 minutes and shared by everyone, so they use none of your hourly limit. A dot can be added to your dashboard from its popup.',
                    'PIREPs are pilot reports from aviationweather.gov, US only, refreshed every 5 minutes through our server and shared by everyone (airliner AIREPs are left out).',
                    'TFRs come from the FAA TFR site (tfr.faa.gov), US only, refreshed every 10 minutes and shared by everyone; advisory only and not a sole source for preflight, as new TFRs may be missing.'
                ]
            },
            route: {
                title: 'Route briefing',
                help: 'helpRouteBriefing',
                bullets: [
                    'Tap <b>🧭 Route</b>, then pick <b>2 to 5 stops</b> by tapping pins on the map or the airport chips.',
                    'Enter the <b>departure time</b> (it follows your Times setting: UTC, airport or device time) and the <b>total flight time</b>. The time is split between legs by distance. You can edit each leg.',
                    'Each stop is checked at <b>its own ETA</b> against <b>your personal minimums</b> (Tools).',
                    '<b>GO</b> = every stop is within your minimums at its ETA. <b>MARGINAL</b> = a stop is only marginal (for example a TEMPO/PROB group) or has no data. <b>NO-GO</b> = a stop is below your minimums at its ETA. <b>Set minimums</b> = no minimums profile chosen yet.',
                    'Tap <b>Copy summary</b> to paste the briefing into a message.'
                ],
                more: [
                    'Limits: it checks <b>airports only</b>, not en-route weather, and uses TAF where it exists, otherwise a model estimate. Planning aid only: get an official briefing.'
                ]
            },
            trend: {
                title: 'How to read the 24H trend',
                help: 'helpTrend',
                bullets: [
                    'The chart shows <b style="color:#ff453a;">temperature (red)</b> and <b style="color:#0a84ff;">dew point (blue)</b>. When they meet, fog is likely.',
                    'The <b>NOW</b> line marks the current time. Dots are real METAR observations for past hours. The past is drawn darker.',
                    '<b>OBS</b> strip = what the METARs reported. <b>EST. CATEGORY</b> strip = flight category <i>estimated</i> from the computer model (not a forecast), compared with the TAF. <b>⚠ worse than TAF</b> means the estimate is worse than the TAF. <b>Model disagrees with METAR</b> means the model is off right now, so trust the METAR.',
                    '<b>WIND</b> strip = the steady wind; its colour checks your minimums (steady wind, gust and crosswind). <b>GUST</b> row (only when it is gusting) = gusts 10 kt or more above the steady wind, on the hour they occur.',
                    '<b>CLOUD L/M/H</b> = low, middle and high cloud cover. <b>RAIN</b> = chance of rain %, with ⚡ for storms. <b>FREEZING LVL</b> = height of 0°C. <b>MODEL MSLP / DA</b> = the model\'s sea-level pressure (not an altimeter setting: use the METAR QNH) and density altitude.',
                    'The line under the title says when this data was <b>downloaded</b>. It turns <b style="color:var(--warn);">amber</b> after 1 hour and <b style="color:var(--danger);">red</b> after 3 hours: reopen the airport to refresh it.',
                    '<b>COMPARE MODELS</b> (below the strips, or <b>Models</b> in the title bar) = the flight category from five models (Auto, GFS, ECMWF, ICON, JMA). <b>AGREEMENT</b>: <b style="color:#32d74b;">green</b> all the same, <b style="color:#ff9f0a;">amber</b> one category apart, <b style="color:#ff453a;">red</b> two or more apart or the wind differs by 10 kt or more. Striped = ceiling only (that model gives no visibility). Tap an hour to see every model next to the TAF.',
                    'Tap the chart for an hour-by-hour detail sheet. Change units in ⚙ Settings &amp; Help (<b>Units ⚙</b>).'
                ],
                more: [
                    'Open-Meteo is a computer model, not an official forecast. <b>Advisory only: use the METAR and TAF for decisions.</b>'
                ]
            },
            mos: {
                title: 'How to read MOS guidance',
                help: 'helpMos',
                bullets: [
                    '<b>MOS</b> is computer guidance from National Weather Service models, for US airports only. It is <b>not a TAF</b>: useful where there is no TAF, or to see the next days.',
                    'Top strip: <b>GFS LAMP</b>, one block per hour for the next 25 hours, from a new run every hour. Lower strip: <b>NBM</b> (National Blend of Models) for the days after.',
                    'Each block is the flight category, the worse of ceiling and visibility: <b style="color:#32d74b;">VFR</b>, <b style="color:#0a84ff;">MVFR</b>, <b style="color:#ff453a;">IFR</b>, <b style="color:#bf5af2;">LIFR</b>. The sentence above the strip sums up the next 25 hours.',
                    'Times are Zulu (UTC). The grey numbers under them are the airport\'s <b>local hour</b>. Today / Tomorrow follow the airport\'s local date.',
                    '<b>IF PRECIPITATION OCCURS</b> = the category LAMP expects <i>if</i> it rains or snows at that hour. Usually worse. Shown only when it differs.',
                    '<b>WIND</b> = direction and speed every 3 hours; <b style="color:#ff9f0a;">G</b> = gust. <b>CHANCE OF PRECIP</b> bars = chance of precipitation at that hour; <b>⚡</b> = 10% or more chance of lightning in that hour. A gap = no value.',
                    '<b>Tap a block</b> to see that time decoded under the strip (wind, visibility, ceiling, sky, temperature). <b>‹ ›</b> steps through the periods.',
                    'The line under the title is the age of the model run, e.g. <b>LAMP run 2100Z · 50m ago</b>. A new run normally comes every hour: <b style="color:var(--warn);">amber</b> after 3 hours, <b style="color:var(--danger);">red</b> after 6 hours means the feed is behind.'
                ],
                more: [
                    'Some US airports have no MOS: the pane then says so. Supplemental only: <b>use the TAF where one exists.</b>'
                ]
            },
            winds: {
                title: 'How to read the winds aloft',
                help: 'helpWinds',
                bullets: [
                    'Rows are altitudes: <b>3,000–12,000 ft</b> above sea level, then flight levels <b>FL180–FL390</b>. Columns are times: <b>NOW</b>, then every 3 hours to +24 h (Z = UTC, L = local).',
                    'Each box shows the wind <b>direction (true) and speed</b>, with an arrow, and the <b>temperature</b> below. <b>LT VAR</b> = light and variable (under 5 kt).',
                    'Shading shows wind strength (kt): <b style="color:#64b5f6;">25–49</b>, <b style="color:#ff9f0a;">50–74</b>, <b style="color:#ff453a;">75+</b>. Temperatures from 0 to −20° are shown in amber: <b>icing is possible in cloud</b>. <b>❄</b> marks those boxes where the air is also moist (humidity 85%+).',
                    'The <b>0°C LVL</b> row at the top is the freezing level for each time (<b>SFC</b> = already freezing at the airport).',
                    'Buttons at the top pick the forecast model: <b>Auto</b> (best for the area; in the US the 3 km HRRR, then GFS), <b>GFS</b> (US), <b>ECMWF</b> (European), <b>ICON</b> (German). The other models load in the background: a <b>dashed box</b> means they disagree by more than 15 kt there, so treat that value with caution.',
                    '<b>—</b> = no value: below the lowest model level, or within 1,500 ft of the airport (as on the official winds-aloft forecast).',
                    'Tap a time at the top for the hour-by-hour detail sheet. Tap a dashed box to see how far apart the models are.',
                    'The line under the title says when the selected model was <b>downloaded</b>. It turns <b style="color:var(--warn);">amber</b> after 1 hour and <b style="color:var(--danger);">red</b> after 3 hours.'
                ],
                more: [
                    'Values come from computer-model forecasts delivered by Open-Meteo and are interpolated between pressure levels. They are not the official winds-aloft forecast. Other apps (ForeFlight, Garmin) may use a different model, an older run, a different time or the nearest forecast point, so low-level winds especially can differ. Open <b>Sources &amp; method</b> under the table for details. <b>Advisory only.</b>'
                ]
            }
        };

        function renderHelpGuides() {
            document.querySelectorAll('[data-guide]').forEach(el => {
                const g = GUIDES[el.dataset.guide];
                if (!g) return;
                el.innerHTML = '<ul class="guide-list">' + g.bullets.concat(g.more || []).map(t => `<li>${t}</li>`).join('') + '</ul>';
            });
        }

        renderHelpGuides();   // scripts load at the end of <body>, so the Help entries already exist

        function openGuide(key) {
            const g = GUIDES[key], modal = document.getElementById('guideModal');
            if (!g || !modal) return;
            modal.classList.remove('cmp-open');
            document.getElementById('guideTitle').textContent = g.title;
            document.getElementById('guideBody').innerHTML = '<ul class="guide-list">' + g.bullets.map(t => `<li>${t}</li>`).join('') + '</ul>';
            const more = document.getElementById('guideMore');
            more.style.display = '';
            more.onclick = () => openHelpEntry(g.help);
            modal.style.display = 'block';
        }

        // ── Quick links to the Aviation Weather Center (aviationweather.gov) ──
        // One sheet (re-uses the guide sheet), opened from the METAR tab, the
        // dashboard toolbar and the route panel.
        const AWC_SITE = 'https://aviationweather.gov';
        function awcCurrentIcao() {
            const v = (document.getElementById('icao')?.value || '').trim();
            if (v) return v;
            try { return (typeof _dashDefaultAirport === 'function' && _dashDefaultAirport()) || localStorage.getItem('efb_last_icao') || ''; } catch (e) { return ''; }
        }
        function openAwcSheet(icao) {
            const modal = document.getElementById('guideModal');
            if (!modal) return;
            modal.classList.remove('cmp-open');
            icao = String(icao || '').trim().toUpperCase();
            if (!/^[A-Z0-9]{3,4}$/.test(icao)) icao = '';
            const links = [];
            if (icao) links.push(['📄', `${icao} METAR & TAF`, 'Latest reports, last 6 hours and the TAF',
                `${AWC_SITE}/data/metar/?id=${encodeURIComponent(icao)}&hours=6&include_taf=yes`]);
            links.push(
                ['⚡', 'SIGMET / AIRMET', 'Active SIGMET and AIRMET areas on a map', `${AWC_SITE}/sigmet/`],
                ['🗺️', 'Graphical forecasts (GFA)', 'Clouds, weather and G-AIRMETs (US coverage)', `${AWC_SITE}/gfa/`],
                ['🌐', 'aviationweather.gov', 'All AWC products', `${AWC_SITE}/`]);
            document.getElementById('guideTitle').textContent = 'Aviation Weather Center';
            document.getElementById('guideBody').innerHTML = '<div class="awc-links">' + links.map(([ic, t, d, u]) =>
                `<a class="awc-link" href="${escHtml(u)}" target="_blank" rel="noopener" onclick="closeGuide()">` +
                `<span class="awc-ic">${ic}</span><span class="awc-tx"><b>${escHtml(t)}</b><span>${escHtml(d)}</span></span><span class="awc-go">↗</span></a>`).join('') +
                '</div><div class="awc-note">Opens aviationweather.gov in your browser.</div>';
            document.getElementById('guideMore').style.display = 'none';
            modal.style.display = 'block';
        }
        function closeGuide() {
            const modal = document.getElementById('guideModal');
            if (modal) { modal.style.display = 'none'; modal.classList.remove('cmp-open'); }
            clearTimeout(_cmpWait);
        }

        // ── Compare sources: one airport, now + next 12 h, in priority order ──
        // METAR (observed) > TAF (official forecast) > MOS (NWS model guidance, US only) > model (Open-Meteo, the 24H TREND).
        // Opened by tapping the flight-category badge in the top bar; re-uses the guide sheet (taller).
        // Each hour: the category from every source that covers it; hours where they disagree are marked.
        let _cmpWait = 0;
        const _CMP_SRC = [['taf', 'TAF'], ['mos', 'MOS'], ['model', 'Model']];
        function _cmpWind(w, model) {
            if (!w || w.spd == null) return 'wind --';
            if (w.spd === 0) return 'Calm';
            const dir = w.dir === 'VRB' ? 'VRB' : w.dir == null ? '--' : String(Math.round(w.dir / 10) * 10 || 360).padStart(3, '0') + '°';
            const g = w.gust && (!model || w.gust >= w.spd + 10) ? 'G' + windSpeedNum(w.gust) : '';   // model gusts: only when they count (as in the trend)
            return `${dir} ${windSpeedNum(w.spd)}${g} ${windUnitLabel()}`;
        }
        function _cmpVis(sm) {
            if (sm == null) return '--';
            if (getVisUnit() === 'km') { const km = sm * 1.609; return km >= 10 ? '10+ km' : km.toFixed(km < 5 ? 1 : 0) + ' km'; }
            return sm >= 6 ? '6+ SM' : (Math.round(sm * 4) / 4) + ' SM';
        }
        const _cmpCeil = (ft, approx) => ft == null || ft >= 9999 ? 'none' : (approx ? '≈ ' : '') + formatAltDisplay(ft);
        // One source at one time (ms). null = that source does not cover the hour.
        function _cmpAt(src, ms, isNow) {
            const H = 3600000;
            if (src === 'metar') {
                const m = typeof lastMetarObj !== 'undefined' ? lastMetarObj : null;
                if (!m || !isNow) return null;
                const vis = m.visibility && m.visibility.value != null ? visToSM(m.visibility.value, m.units && m.units.visibility) : null;
                const ceil = typeof getCeilingFt === 'function' ? getCeilingFt(m.clouds || []) : null;
                return { cat: m.flight_rules || _catFrom(ceil, vis), wind: currentWind || null, vis: _cmpVis(vis),
                         ceil: ceil != null ? _cmpCeil(ceil) : metarSky(m).st === 'none' ? 'not reported' : (m.clouds || []).some(c => ['BKN', 'OVC', 'VV'].includes(c.type)) ? 'height unknown' : 'none' };
            }
            if (src === 'taf') {
                const st = typeof tafDataCache !== 'undefined' && tafDataCache ? tafStateAt(tafDataCache, tafUnitsCache, ms) : null;
                if (!st) return null;
                return { cat: st.cat, wind: st.wind, vis: _cmpVis(st.vis), ceil: _cmpCeil(st.ceil),
                         temp: st.temp ? { cat: st.temp.cat, type: st.temp.type.replace(/^PROB(\d+).*/, 'PROB$1'), vis: _cmpVis(st.temp.vis), ceil: _cmpCeil(st.temp.ceil) } : null };
            }
            if (src === 'mos') {
                const d = typeof mosData !== 'undefined' ? mosData : null;
                const near = (rows, win) => (rows || []).reduce((b, r) => { const dt = Math.abs(Date.parse(r.t) - ms); return dt <= win && (!b || dt < b.dt) ? { r, dt } : b; }, null);
                const l = near(d && d.lamp && d.lamp.rows, H / 2);
                if (l && l.r.cat) return { cat: l.r.cat, wind: { dir: l.r.wdir, spd: l.r.wspd, gust: l.r.gust }, vis: _mosVisTxt(l.r.vis), ceil: _mosCigTxt(l.r.cig), kind: 'LAMP' };
                const n = near(d && d.nbm && d.nbm.rows, 1.5 * H);
                if (n && n.r.cat) return { cat: n.r.cat, wind: { dir: n.r.wdir, spd: n.r.wspd, gust: n.r.gust }, vis: _mosVisSM(n.r.visSM), ceil: n.r.cigFt == null ? '--' : n.r.cigFt < 0 ? 'none' : formatAltDisplay(n.r.cigFt), kind: 'NBM' };
                return null;
            }
            if (src === 'model') {
                const h = typeof meteoDataCache !== 'undefined' ? meteoDataCache : null;
                if (!h || !h.time) return null;
                const i = meteoIndexAt(h, ms);
                if (i == null || i < 0 || Math.abs(meteoUtcMs(h, i) - ms) > 0.75 * H) return null;
                const cat = modelFlightCategory(h, i);
                if (!cat) return null;
                const num = k => h[k] && typeof h[k][i] === 'number' ? h[k][i] : null;
                return { cat, wind: { dir: num('wind_direction_10m'), spd: num('wind_speed_10m') == null ? null : Math.round(num('wind_speed_10m')), gust: num('wind_gusts_10m') == null ? null : Math.round(num('wind_gusts_10m')) },
                         vis: _cmpVis(num('visibility') == null ? null : num('visibility') / 1609.34), ceil: _cmpCeil(modelCeilingFt(h, i), true), model: true };
            }
            return null;
        }
        function _cmpChip(c, small) { return c ? `<span class="cmp-c cmp-${c}${small ? ' cmp-s' : ''}">${c}</span>` : '<span class="cmp-c cmp-none">–</span>'; }
        function compareRows() {
            const H = 3600000, now = Date.now(), first = Math.floor(now / H) * H + H;
            return [now].concat(Array.from({ length: 12 }, (_, k) => first + k * H)).map((ms, k) => {
                const r = { ms, now: k === 0, metar: _cmpAt('metar', ms, k === 0) };
                _CMP_SRC.forEach(([s]) => { r[s] = _cmpAt(s, ms, k === 0); });
                const cats = ['metar', 'taf', 'mos', 'model'].map(s => r[s] && r[s].cat).filter(Boolean);
                r.use = ['metar', 'taf', 'mos', 'model'].find(s => r[s] && r[s].cat) || null;   // highest-priority source for this hour
                r.disagree = new Set(cats).size > 1;
                r.worse = r.use ? ['taf', 'mos', 'model'].filter(s => s !== r.use && r[s] && r[s].cat && _CAT_RANK[r[s].cat] > _CAT_RANK[r[r.use].cat]) : [];   // a lower-priority source forecasts worse (rank: VFR 0 … LIFR 3)
                return r;
            });
        }
        function openCompare() {
            const icao = (stationData && stationData.icao) || awcCurrentIcao();
            const haveAny = (typeof lastMetarObj !== 'undefined' && lastMetarObj) || (typeof tafDataCache !== 'undefined' && tafDataCache);
            if (!icao || !haveAny) { toggleLegend(true); return; }   // nothing loaded yet: the colour legend, as before
            const modal = document.getElementById('guideModal');
            if (!modal) return;
            if (!meteoDataCache && typeof ensureMeteogram === 'function') ensureMeteogram();
            modal.classList.add('cmp-open');
            document.getElementById('guideTitle').textContent = 'Compare sources · ' + icao;
            document.getElementById('guideMore').style.display = 'none';
            renderCompare();
            modal.style.display = 'block';
            // model or MOS still downloading: fill them in when they arrive (up to 15 s)
            let tries = 0;
            clearTimeout(_cmpWait);
            const wait = () => { _cmpWait = setTimeout(() => { if (modal.style.display === 'none' || !modal.classList.contains('cmp-open')) return;
                renderCompare(); if (++tries < 15 && (!meteoDataCache || (_mosState === 'loading'))) wait(); }, 1000); };
            if (!meteoDataCache || _mosState === 'loading') wait();
        }
        function renderCompare() {
            const body = document.getElementById('guideBody');
            if (!body) return;
            const rows = compareRows(), us = isMosAirport((stationData && stationData.icao) || ''), open = new Set([...body.querySelectorAll('.cmp-row.cmp-open')].map(x => x.dataset.k));
            const hourTxt = ms => { const h = _mosHour(new Date(ms).toISOString()); return `${h.z}${h.l ? '<span>' + h.l + '</span>' : ''}`; };
            const name = { metar: 'METAR', taf: 'TAF', mos: 'MOS', model: 'Model' };
            // bottom line, per source: worst category in the window and when it starts
            const line = s => {
                const has = rows.filter(r => r[s] && r[s].cat);
                if (!has.length) return null;
                const worst = ['LIFR', 'IFR', 'MVFR', 'VFR'].find(c => has.some(r => r[s].cat === c));
                const firstW = has.find(r => r[s].cat === worst);
                const all = has.every(r => r[s].cat === worst);
                const at = r => r.now ? 'now' : _mosHour(new Date(r.ms).toISOString()).z;
                let txt = `<b>${name[s]}</b> ${_cmpChip(worst, true)} ${all ? 'throughout' : 'from ' + at(firstW)}`;
                // TAF: a TEMPO/PROB group worse than the base forecast is part of the bottom line
                const tw = s === 'taf' ? has.filter(r => r.taf.temp && _CAT_RANK[r.taf.temp.cat] > _CAT_RANK[worst]) : [];
                if (tw.length) { const c = ['LIFR', 'IFR', 'MVFR'].find(c => tw.some(r => r.taf.temp.cat === c)), f = tw.find(r => r.taf.temp.cat === c);
                    txt += `, ${f.taf.temp.type} ${_cmpChip(c, true)} from ${at(f)}`; }
                return txt;
            };
            const nDis = rows.filter(r => r.disagree).length;
            const m = rows[0].metar;
            let html = `<div class="cmp-note">Order of priority: <b>METAR</b> (observed) → <b>TAF</b> → <b>MOS</b> → <b>Model</b>. Use for planning only, with an official briefing.</div>`;
            html += m ? `<div class="cmp-now"><div class="cmp-now-h">Now · METAR ${_cmpChip(m.cat)}</div><div>${_cmpWind(m.wind)} · vis ${m.vis} · ceiling ${m.ceil}</div></div>`
                      : `<div class="cmp-now cmp-miss">No METAR loaded</div>`;
            html += `<div class="cmp-sum">${['taf', 'mos', 'model'].map(line).filter(Boolean).join('<br>') || 'No forecast data loaded'}</div>`;
            html += `<div class="cmp-flag ${nDis ? 'cmp-flag-on' : ''}">${nDis ? `⚠ Sources disagree in ${nDis} of ${rows.length} hours: tap a marked hour for details` : '✓ All loaded sources agree on the category'}</div>`;
            html += `<div class="cmp-grid"><div class="cmp-hd"><div>UTC</div>${_CMP_SRC.map(([, n]) => `<div>${n}</div>`).join('')}</div>`;
            html += rows.map((r, k) => {
                const cells = _CMP_SRC.map(([s]) => {
                    const x = r[s];
                    const miss = s === 'mos' && !us ? 'US only' : s === 'taf' && !rows.some(q => q.taf) ? 'no TAF' : '';
                    return `<div class="${r.worse.includes(s) ? 'cmp-worse' : ''}">${x ? _cmpChip(x.cat) + (s === 'taf' && x.temp ? `<em>${x.temp.type} ${x.temp.cat}</em>` : '') : miss && k === 0 ? `<i>${miss}</i>` : _cmpChip(null)}</div>`;
                }).join('');
                const det = ['metar', 'taf', 'mos', 'model'].filter(s => r[s]).map(s => { const x = r[s];
                    return `<div class="cmp-d"><b>${name[s]}${x.kind ? ' ' + x.kind : ''}${s === r.use ? ' ★' : ''}</b><span>${_cmpChip(x.cat, true)} ${_cmpWind(x.wind, x.model)} · vis ${x.vis} · ceiling ${x.ceil}`
                        + (x.temp ? `<br>${x.temp.type}: ${_cmpChip(x.temp.cat, true)} vis ${x.temp.vis} · ceiling ${x.temp.ceil}` : '') + '</span></div>'; }).join('');
                return `<div class="cmp-row${r.disagree ? ' cmp-dis' : ''}${open.has(String(k)) ? ' cmp-open' : ''}" data-k="${k}" onclick="this.classList.toggle('cmp-open')">
                    <div class="cmp-t">${r.now ? 'Now' : hourTxt(r.ms)}</div>${cells}
                    <div class="cmp-det">${det || '<div class="cmp-d">No data for this hour</div>'}${r.use ? '<div class="cmp-d cmp-key">★ = highest-priority source for this hour</div>' : ''}</div></div>`;
            }).join('') + '</div>';
            const pend = [!meteoDataCache ? 'model' : '', us && _mosState === 'loading' ? 'MOS' : ''].filter(Boolean);
            html += `<div class="cmp-foot">${pend.length ? 'Loading ' + pend.join(' and ') + '… ' : ''}Yellow edge = sources disagree; yellow ring = a lower-priority source forecasts worse. Grey numbers = local hour. MOS = GFS LAMP hourly, then NBM. Model ceiling is an estimate. <button type="button" class="cmp-legend" onclick="closeGuide(); toggleLegend(true)">Colour legend ›</button></div>`;
            body.innerHTML = html;
        }
        /** Switch to the Help tab and open (and scroll to) one entry. */
        function openHelpEntry(id) {
            closeGuide();
            setTab('help');
            setTimeout(() => {
                const el = document.getElementById(id);
                if (!el) return;
                const sec = el.closest('.help-section');
                if (sec) {
                    document.querySelectorAll('.help-section.open').forEach(s => { if (s !== sec) s.classList.remove('open'); });
                    sec.classList.add('open');
                }
                el.scrollIntoView({ block: 'start', behavior: 'smooth' });
                el.classList.add('help-flash');
                setTimeout(() => el.classList.remove('help-flash'), 2000);
            }, 80);
        }

        const WHATS_NEW_MAX_RELEASES = 5;   // popup: at most this many releases
        const WHATS_NEW_ITEM_BUDGET  = 8;   // popup: full items before switching to one-line rows

        // Numeric semver compare: >0 if a is newer than b, <0 if older, 0 if equal.
        function cmpVersion(a, b) {
            const pa = String(a).split('.').map(n => parseInt(n, 10) || 0);
            const pb = String(b).split('.').map(n => parseInt(n, 10) || 0);
            for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
                const d = (pa[i] || 0) - (pb[i] || 0);
                if (d) return d < 0 ? -1 : 1;
            }
            return 0;
        }

        function _isValidVersion(v) { return typeof v === 'string' && /^\d+(\.\d+){0,2}$/.test(v); }
        function _stripVerPrefix(s) {
            const x = String(s || '').replace(/^v\d+(\.\d+)*:\s*/i, '');
            return x.charAt(0).toUpperCase() + x.slice(1);
        }
        function _fmtReleaseDate(d) {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
            if (!m) return d || '';
            const mon = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m[2] - 1];
            return `${+m[3]} ${mon} ${m[1]}`;
        }

        // One entry per version (first occurrence wins), no rolled-back/restored markers.
        function _popupReleases() {
            const seen = new Set(), out = [];
            (window.RELEASES || []).forEach(r => {
                if (!r || r.status === 'rolled-back' || r.status === 'restored' || seen.has(r.v)) return;
                seen.add(r.v);
                if (cmpVersion(r.v, WHATS_NEW.version) <= 0) out.push(r);
            });
            return out;
        }

        // Which releases the popup covers for a given last-seen version.
        function selectWhatsNewReleases(seenVersion) {
            const all = _popupReleases();
            if (!seenVersion) return all.slice(0, 1);                     // first run: latest only
            if (!_isValidVersion(seenVersion)) return all.slice(0, 3);    // garbled value
            const sel = all.filter(r => cmpVersion(r.v, seenVersion) > 0).slice(0, WHATS_NEW_MAX_RELEASES);
            // A major release (major: true in releases.js) stands alone in the popup: it already sums up the
            // smaller versions before it, which stay in Version History.
            return (sel[0] && sel[0].major) ? sel.slice(0, 1) : sel;
        }

        // An item with `feature` (a feature in testing) is left out for users who don't have it, in the pop-up and in the history; testers and an admin session see it.
        function _newsItems(r) {
            return (r.items || []).filter(c => !c.feature || window._isAdminSession || (typeof featureOn === 'function' && featureOn(c.feature)));
        }

        // Are users told about this version at all? The admin decides (Admin → Update pop-up, 5.70.0): get_config brings
        // news = { from: '5.71.0' }, which means that version and every later one, or null. Until an answer is here nothing shows.
        function newsAllowed(v) {
            const n = window._news;
            return !!n && _isValidVersion(n.from) && cmpVersion(v, n.from) >= 0;
        }
        // The answer takes a moment, so on a slow connection the user may already be typing or have another window open
        function _newsBusy() {
            const at = document.activeElement, hub = document.getElementById('settingsHub');
            return !!(at && /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) || !!(hub && !hub.hidden) ||
                !!document.querySelector('.modal-overlay.active, .whatsnew-overlay.show, .whatsnew-overlay.active:not(#whatsNewModal), .rp-ov, #wishPond');
        }
        let _newsTimer = 0, _newsWaits = 0;   // due, but the user is busy: it looks again for up to two minutes, and the windows that come after it wait (_wishReady)

        function checkWhatsNew() {
            clearTimeout(_newsTimer); _newsTimer = 0;
            let seenVersion = null;
            try { seenVersion = localStorage.getItem('efb_seen_version'); } catch (e) {}
            if (seenVersion === WHATS_NEW.version) return;   // already seen this version
            // Brand-new user: the welcome guide is already on screen, so don't stack
            // a second popup on top of it. They start "up to date".
            try {
                if (!seenVersion && !localStorage.getItem('efb_onboarded') && !document.getElementById('icao')?.value) {
                    localStorage.setItem('efb_seen_version', WHATS_NEW.version);
                    return;
                }
            } catch (e) {}
            if (!newsAllowed(WHATS_NEW.version)) return;   // it came quietly. Not marked as seen: the admin may still decide to tell everyone
            const rels = selectWhatsNewReleases(seenVersion).filter(r => newsAllowed(r.v) && (!(r.items || []).length || _newsItems(r).length));
            if (!rels.length) {   // nothing in it for this user: counts as seen, or it would come up the day a feature in testing is switched on for everyone (5.69.0)
                try { localStorage.setItem('efb_seen_version', WHATS_NEW.version); } catch (e) {}
                return;
            }
            if (_newsBusy()) { if (++_newsWaits < 200) _newsTimer = setTimeout(checkWhatsNew, 600); return; }

            const sub = document.getElementById('whatsNewVersion');
            sub.innerText = (seenVersion && _isValidVersion(seenVersion) && rels.length > 1)
                ? `What's new since v${seenVersion}`
                : `What's new in v${rels[0].v}`;

            let used = 0, full = true;
            const html = rels.map(r => {
                const items = _newsItems(r);
                const n = Math.max(items.length, 1);
                if (full && (used === 0 || used + n <= WHATS_NEW_ITEM_BUDGET)) {
                    used += n;
                    const body = items.length ? items.map(c => `
                <div class="whatsnew-item">
                    <div class="whatsnew-icon">${escHtml(c.icon)}</div>
                    <div class="whatsnew-item-text">
                        <div class="whatsnew-item-title">${escHtml(c.title)}</div>
                        <div class="whatsnew-item-desc">${escHtml(c.desc)}</div>
                    </div>
                </div>`).join('') : `
                <div class="whatsnew-item"><div class="whatsnew-icon">•</div>
                    <div class="whatsnew-item-text"><div class="whatsnew-item-desc">${escHtml(_stripVerPrefix(r.summary))}</div></div>
                </div>`;
                    return (rels.length > 1 ? `<div class="whatsnew-ver">v${escHtml(r.v)}</div>` : '') + body;
                }
                full = false;
                const title = items.length ? items[0].title : _stripVerPrefix(r.summary);
                return `<div class="whatsnew-compact">v${escHtml(r.v)} · ${escHtml(title)}</div>`;
            }).join('');
            document.getElementById('whatsNewList').innerHTML = html;
            document.getElementById('whatsNewModal').classList.add('active');
        }

        function closeWhatsNew() {
            try { localStorage.setItem('efb_seen_version', WHATS_NEW.version); } catch (e) {}
            document.getElementById('whatsNewModal').classList.remove('active');
        }

        function openVersionHistoryFromPopup() {
            closeWhatsNew();
            if (typeof setTab === 'function') setTab('help');
            const sec = document.getElementById('helpWhatsNewSection');
            if (sec) {
                document.querySelectorAll('.help-section.open').forEach(s => s.classList.remove('open'));
                sec.classList.add('open');
                setTimeout(() => sec.scrollIntoView({ block: 'start' }), 50);
            }
        }

        // ---------------- Version History (Help tab) ----------------
        const _vh = { filter: '', tech: false, open: new Set(), groupsOpen: null };

        // Releases grouped by minor version (5.10, 5.9 …), newest first; names/highlights from RELEASE_GROUPS.
        function _relMinor(v) { return String(v).split('.').slice(0, 2).join('.'); }
        function _releaseGroups() {
            const all = window.RELEASES || [], meta = window.RELEASE_GROUPS || {}, groups = [], at = {};
            all.forEach((r, i) => {
                const m = _relMinor(r.v);
                if (!(m in at)) { at[m] = groups.length; groups.push({ m, meta: meta[m] || {}, list: [] }); }
                groups[at[m]].list.push({ r, i });
            });
            return groups;
        }
        function _groupHtml(g, open) {
            const n = g.list.length, newest = g.list[0].r, oldest = g.list[n - 1].r;
            const d1 = _fmtReleaseDate(oldest.date), d2 = _fmtReleaseDate(newest.date);
            const when = d1 === d2 ? d2 : `${d1} – ${d2}`;
            const hl = (g.meta.highlights || []).map(t => `<li>${escHtml(t)}</li>`).join('');
            const cards = g.list.map(({ r, i }) => _releaseCardHtml(r, i, i === 0 || _vh.open.has(_releaseKey(r, i)))).join('');
            return `
            <div class="vh-group${open ? ' open' : ''}" data-group="${escHtml(g.m)}">
                <div class="vh-group-head" onclick="toggleVersionGroup(this.parentNode)">
                    <div class="vh-group-ver">v${escHtml(g.m)}</div>
                    <div class="vh-group-main">
                        <div class="vh-group-title">${escHtml(g.meta.title || 'Version ' + g.m)}</div>
                        <div class="vh-group-date">${escHtml(when)} · ${n} update${n === 1 ? '' : 's'}</div>
                    </div>
                    <span class="vh-chev">▾</span>
                </div>
                ${hl ? `<ul class="vh-group-hl">${hl}</ul>` : ''}
                <div class="vh-group-body">${cards}</div>
            </div>`;
        }
        function toggleVersionGroup(el) {
            const open = el.classList.toggle('open');
            if (!_vh.groupsOpen) _vh.groupsOpen = new Set();
            const m = el.getAttribute('data-group');
            if (open) _vh.groupsOpen.add(m); else _vh.groupsOpen.delete(m);
        }

        function _releaseKey(r, i) { return r.v + (r.status ? ':' + r.status : '') + '#' + i; }

        function _releaseLinks(r) {
            const base = 'https://github.com/vincent6786/Notion_metar_advanced';
            if (r.prev && r.sha) return `${base}/compare/${r.prev}...${r.sha}`;
            if (r.prev) return `${base}/compare/${r.prev}...main`;
            if (r.sha) return `${base}/commit/${r.sha}`;
            return base;
        }

        function _releaseCardHtml(r, i, expanded) {
            const s = r.stats;
            const badge = r.status === 'rolled-back' ? '<span class="vh-badge vh-red">Rolled back</span>'
                        : r.status === 'restored'    ? '<span class="vh-badge vh-grey">Restored</span>' : '';
            const parts = [];
            if (s) {
                parts.push(`${s.files} file${s.files === 1 ? '' : 's'}`);
                parts.push(`+${s.added} / −${s.removed} lines`);
            }
            if (r.commits) parts.push(`${r.commits} commit${r.commits === 1 ? '' : 's'}`);
            const tot = s ? (s.added + s.removed) : 0;
            const bar = tot ? `<div class="vh-bar"><span class="vh-bar-add" style="width:${(s.added / tot * 100).toFixed(1)}%"></span><span class="vh-bar-del" style="width:${(s.removed / tot * 100).toFixed(1)}%"></span></div>` : '';
            const items = _newsItems(r).map(c => `
                <div class="vh-item"><div class="vh-item-icon">${escHtml(c.icon)}</div>
                    <div><div class="vh-item-title">${escHtml(c.title)}</div><div class="vh-item-desc">${escHtml(c.desc)}</div></div></div>`).join('');
            const tech = [r.summary ? _stripVerPrefix(r.summary) : null].concat(r.notes || []).filter(Boolean);   // developer wording, shown with "technical notes"
            const notes = tech.length
                ? `<ul class="vh-notes">${tech.map(n => `<li>${escHtml(n)}</li>`).join('')}</ul>` : '';
            const link = _releaseLinks(r);
            return `
            <div class="vh-card${expanded ? ' open' : ''}" data-key="${escHtml(_releaseKey(r, i))}">
                <div class="vh-head" onclick="toggleVersionCard(this.parentNode)">
                    <div class="vh-head-main">
                        <div class="vh-title">v${escHtml(r.v)} <span class="vh-date">· ${escHtml(_fmtReleaseDate(r.date))}</span>${badge}</div>
                        <div class="vh-summary">${escHtml(r.title || _stripVerPrefix(r.summary))}</div>
                    </div>
                    <span class="vh-chev">▾</span>
                </div>
                <div class="vh-body">
                    ${parts.length ? `<div class="vh-size">${escHtml(parts.join(' · '))}</div>` : ''}${bar}
                    ${items}
                    ${notes ? `<div class="vh-notes-wrap">${notes}</div>` : ''}
                    <a class="vh-link" href="${escHtml(link)}" target="_blank" rel="noopener">${r.prev ? 'View code changes on GitHub ↗' : 'View commit on GitHub ↗'}</a>
                </div>
            </div>`;
        }

        function toggleVersionCard(card) {
            const open = card.classList.toggle('open');
            const k = card.getAttribute('data-key');
            if (open) _vh.open.add(k); else _vh.open.delete(k);
        }

        function _versionHistorySummary() {
            const rel = window.RELEASES || [];
            const versions = new Set(rel.map(r => r.v));
            const minors = new Set(rel.map(r => _relMinor(r.v)));
            const commits = rel.reduce((n, r) => n + (r.commits || 0), 0);
            const oldest = rel[rel.length - 1];
            if (!oldest) return '';
            return `${versions.size} releases in ${minors.size} versions · since v${oldest.v} (${_fmtReleaseDate(oldest.date)}) · ${commits} commits`;
        }

        function renderVersionHistoryList() {
            const listEl = document.getElementById('helpWhatsNewList');
            if (!listEl) return;
            const q = _vh.filter.trim().toLowerCase();
            const all = window.RELEASES || [], meta = window.RELEASE_GROUPS || {};
            let html;
            if (!q) {
                // grouped view: newest version open, the rest folded to their name + highlights
                const groups = _releaseGroups();
                if (!_vh.groupsOpen) _vh.groupsOpen = new Set(groups.length ? [groups[0].m] : []);
                html = groups.map(g => _groupHtml(g, _vh.groupsOpen.has(g.m))).join('');
            } else {
                // search: a flat list of matching releases, each labelled with its version group
                const matches = all.map((r, i) => ({ r, i })).filter(({ r }) => {
                    const g = meta[_relMinor(r.v)] || {};
                    const hay = ['v' + r.v, r.title, r.summary, g.title, _newsItems(r).map(c => c.title + ' ' + c.desc).join(' '),
                                 (r.notes || []).join(' ')].join(' ').toLowerCase();
                    return hay.includes(q);
                });
                html = matches.map(({ r, i }) => _releaseCardHtml(r, i, _vh.open.has(_releaseKey(r, i)))).join('');
                if (!matches.length) html = '<div class="vh-empty">No releases match.</div>';
            }
            listEl.innerHTML = html;
            listEl.classList.toggle('vh-tech-on', _vh.tech);
        }

        function renderHelpWhatsNew() {
            const versionEl = document.getElementById('helpWhatsNewVersion');
            const listEl    = document.getElementById('helpWhatsNewList');
            const toolsEl   = document.getElementById('helpWhatsNewTools');
            if (!versionEl || !listEl) return;
            versionEl.innerText = 'v' + WHATS_NEW.version;
            if (toolsEl && !toolsEl.dataset.ready) {
                toolsEl.dataset.ready = '1';
                toolsEl.innerHTML = `
                    <div class="vh-summary-line" id="vhSummaryLine"></div>
                    <input type="search" id="vhSearch" class="vh-search" placeholder="Search version or text…" autocomplete="off">
                    <label class="vh-toggle"><input type="checkbox" id="vhTech"> Show technical notes</label>`;
                toolsEl.querySelector('#vhSearch').addEventListener('input', e => { _vh.filter = e.target.value; renderVersionHistoryList(); });
                toolsEl.querySelector('#vhTech').addEventListener('change', e => { _vh.tech = e.target.checked; renderVersionHistoryList(); });
            }
            const sum = document.getElementById('vhSummaryLine');
            if (sum) sum.innerText = _versionHistorySummary();
            renderVersionHistoryList();
        }

        function initHelpAccordion() {
            renderHelpGuides();
            document.querySelectorAll('.help-section').forEach(section => {
                const titleEl = section.querySelector('.help-section-title');
                if (!titleEl) return;
        
                // Add chevron to title
                const chevron = document.createElement('span');
                chevron.className = 'help-chevron';
                chevron.innerText = '▼';
                titleEl.appendChild(chevron);
        
                // Wrap all siblings after the title in a .help-body div
                const body = document.createElement('div');
                body.className = 'help-body';
                const children = [...section.children].slice(1); // everything after the title
                children.forEach(el => body.appendChild(el));
                section.appendChild(body);
        
                // Toggle on tap
                titleEl.addEventListener('click', () => {
                    const isOpen = section.classList.contains('open');
                    // Close all
                    document.querySelectorAll('.help-section.open').forEach(s => s.classList.remove('open'));
                    // Open this one if it was closed
                    if (!isOpen) section.classList.add('open');
                });
            });
        
            // Auto-open the What's New section on first load
            const first = document.querySelector('#helpWhatsNewSection');
            if (first) first.classList.add('open');
        }

        function initVersionLabels() {
            const v = window.APP_VERSION || '—';
            const launch = document.getElementById('launchVersion');
            const help   = document.getElementById('helpVersionLabel');
            if (launch) launch.textContent = `VERSION ${v}`;
            if (help)   help.textContent   = `v${v} · Training Edition · Quick reference for all features`;
        }
    
        // ================================================================
        // 1. INDEXEDDB LAYER
        // ================================================================
        const EFB_DB = {
            db: null,

            async init() {
                return new Promise((resolve, reject) => {
                    const req = indexedDB.open('efb_storage_v1', 1);
                    req.onupgradeneeded = (e) => {
                        e.target.result.createObjectStore('settings', { keyPath: 'key' });
                    };
                    req.onsuccess = (e) => { this.db = e.target.result; resolve(); };
                    req.onerror = () => { console.warn('IndexedDB failed, using localStorage'); resolve(); };
                });
            },

            async set(key, value) {
                try { localStorage.setItem(key, JSON.stringify(value)); } catch(e) {}
                if (!this.db) return;
                return new Promise((resolve, reject) => {
                    const tx = this.db.transaction('settings', 'readwrite');
                    tx.objectStore('settings').put({ key, value: JSON.stringify(value) });
                    tx.oncomplete = resolve;
                    tx.onerror = () => reject(tx.error);
                });
            },

            async get(key, fallback = null) {
                if (this.db) {
                    try {
                        const result = await new Promise((resolve, reject) => {
                            const tx = this.db.transaction('settings', 'readonly');
                            const req = tx.objectStore('settings').get(key);
                            req.onsuccess = () => resolve(req.result);
                            req.onerror = () => reject(req.error);
                        });
                        if (result) return JSON.parse(result.value);
                    } catch(e) {}
                }
                const local = localStorage.getItem(key);
                if (local !== null) { try { return JSON.parse(local); } catch(e) {} }
                return fallback;
            },

            async delete(key) {
                try { localStorage.removeItem(key); } catch(e) {}
                if (!this.db) return;
                return new Promise((resolve, reject) => {
                    const tx = this.db.transaction('settings', 'readwrite');
                    tx.objectStore('settings').delete(key);
                    tx.oncomplete = resolve;
                    tx.onerror = () => reject(tx.error);
                });
            }
        };

        // ================================================================
        // 2. CLOUD FUNCTIONS
        // ================================================================
        function getPin() { return localStorage.getItem('efb_cloud_pin') || null; }

        function updateSyncStatus(text, color) {
            const el = document.getElementById('syncStatus');
            if (el) { el.innerText = text; el.style.color = color; }
        }

        // ================================================================
        // 2a. SETTINGS SYNC (preferences shared between devices)
        // ================================================================
        // Registry of synced keys → how the value is stored in localStorage:
        //   'str'  = plain string (what the existing getters read)
        //   'json' = JSON.stringify(value) (same as EFB_DB.set)
        // Everything else is device-local and never leaves the device:
        // efb_storage_mode, efb_cloud_pin, efb_access_code, efb_seen_version, efb_last_load_ts,
        // efb_last_icao, efb_history, efb_tile_cfg, efb_awos_live_v1, efb_onboarded,
        // efb_worldclock_backup*, efb_wa_model, efb_xmas, efb_xmas_always_2026, efb_metar_decoded, efb_taf_decoded, efb_taftrack_open, efb_dash_tip, efb_dash_layout, efb_route_last, efb_coords_v1, efb_launch_next, efb_film_ready, efb_film_day, efb_film_slow, efb_film_all, efb_film_px, efb_film_last, efb_spell_* (theme Spellbound), efb_no_taf, efb_report_replies_seen, efb_announce_dismissed, efb_hidden_tools_last, efb_crosscheck_open, efb_map_forecast_open, efb_trendcmp_open, efb_mc_*, efb_hidden_aircraft, efb_pref_runways_admin, efb_dash_group_collapsed, efb_warn_seen, cache_* and efb_sync_*.
        const SYNC_KEYS = {
            efb_vis_unit: 'str', efb_temp_unit: 'str', efb_press_unit: 'str', efb_alt_unit: 'str', efb_wind_unit: 'str',
            efb_fuel_type: 'str', efb_gng_duration: 'str', efb_appearance: 'str',
            efb_dash_view: 'str', efb_dash_group_mode: 'str', efb_dash_card_style: 'str', efb_map_stations: 'str', efb_map_hazards: 'str', efb_map_webcams: 'str', efb_map_base: 'str', efb_map_tfrs: 'str', efb_map_pireps: 'str', efb_map_wind: 'str',
            cw_mode: 'str', cw_limit: 'str', aero_default_mode: 'str',
            efb_favorites: 'json', efb_multi_airports: 'json', efb_cities_v47: 'json', efb_dash_custom_groups: 'json', efb_dash_group_order: 'json',
            efb_theme: 'json', efb_mins_custom: 'json', efb_mins_active_profile: 'json', efb_default_station: 'json',
            efb_my_resources: 'json', efb_multi_dashboard_enabled: 'json', efb_no_go_banner_enabled: 'json', efb_rose_arcs: 'json',
            efb_xmas_switch_2026: 'json', efb_ny_switch_2027: 'json', efb_season_end_2027: 'json', efb_seasonal_pick: 'str', efb_launch_aircraft: 'str', efb_launch_mode: 'str', efb_launch_picks: 'json',
            efb_runway: 'str', efb_runway_ops: 'str', efb_runway_mode: 'str', efb_runway_picks: 'json', efb_runway_tower: 'str', efb_wx_fx: 'str', efb_ac_favs: 'json', efb_ac_group: 'str', efb_time_zone: 'str', efb_warn_popup: 'str',
            efb_metar_first: 'str',   // METAR tab: 'answer' (default) or 'raw' on top (5.68.0)
            efb_start_film: 'str', efb_start_film_first: 'str', efb_start_film_later: 'str', efb_start_film_wx: 'str', efb_film_asked: 'str',   // startup films (5.66.0); asked = the release window was answered (5.69.0)
            efb_tab_prefs: 'json',   // tab order / hidden tabs / Learn placement (5.60.0)
            efb_preset_applied: 'str'   // so an admin preset applied on one device is not re-applied (over the user's later changes) on another
        };
        const SYNC_PENDING_KEY = 'efb_sync_pending';
        const SYNC_PULLED_KEY  = 'efb_sync_pulled_at';
        const SYNC_FLUSH_DELAY = 1500;
        const SYNC_AWAY_MS     = 2 * 60 * 1000;
        let _syncTimer = null, _syncFlushing = null, _syncNeedsReload = false, _syncHiddenAt = 0;

        function syncKeyFormat(key) {
            if (typeof key !== 'string') return null;
            if (Object.prototype.hasOwnProperty.call(SYNC_KEYS, key)) return SYNC_KEYS[key];
            if (key.startsWith('efb_pref_rwy_')) return 'json';
            return null;
        }
        function syncActive() { return localStorage.getItem('efb_storage_mode') === 'cloud' && !!getPin(); }
        function syncGetPending() {
            try {
                const o = JSON.parse(localStorage.getItem(SYNC_PENDING_KEY) || '{}');
                return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
            } catch (e) { return {}; }
        }
        function syncSetPending(o) {
            try {
                if (Object.keys(o).length) localStorage.setItem(SYNC_PENDING_KEY, JSON.stringify(o));
                else localStorage.removeItem(SYNC_PENDING_KEY);
            } catch (e) {}
        }
        function syncWriteLocal(key, value, fmt) {
            try { localStorage.setItem(key, fmt === 'str' ? String(value) : JSON.stringify(value)); } catch (e) {}
        }
        // Comparable form of a value, so object/string round trips through Redis don't look like changes
        function syncCanon(v) {
            if (v === undefined || v === null) return '\u0000none';
            if (typeof v === 'string') { try { return JSON.stringify(JSON.parse(v)); } catch (e) { return v; } }
            return JSON.stringify(v);
        }
        function syncReadLocal(key, fmt) {
            const raw = localStorage.getItem(key);
            if (raw === null) return undefined;
            if (fmt === 'str') return raw;
            try { return JSON.parse(raw); } catch (e) { return raw; }
        }

        function setLastSyncLabel(iso) {
            const el = document.getElementById('lastSyncTime');
            if (!el || !iso) return;
            const d = new Date(iso);
            if (!isNaN(d)) el.innerText = d.toLocaleString('en-GB', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
        }

        /** Save a preference: localStorage (in the key's own format) + IndexedDB, then queue it for the cloud. */
        // One-time per device: settings that only ever lived on this device (e.g. units
        // chosen before v5.7.20) are uploaded if the cloud doesn't have them yet.
        // Values already in the cloud are never overwritten here.
        async function syncSeedMissing(remote) {
            if (!syncActive() || localStorage.getItem('efb_sync_seeded_v1')) return;
            const have = (remote && typeof remote === 'object') ? remote : {};
            const keys = new Set(Object.keys(SYNC_KEYS));
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith('efb_pref_rwy_')) keys.add(k);
            }
            for (const k of keys) {
                if (Object.prototype.hasOwnProperty.call(have, k)) continue;
                const raw = localStorage.getItem(k);
                let v = null;
                if (raw != null) {
                    if (syncKeyFormat(k) === 'str') v = raw;
                    else { try { v = JSON.parse(raw); } catch (e) { v = raw; } }
                } else {
                    try { v = await EFB_DB.get(k, null); } catch (e) {}
                }
                if (v != null) syncEnqueue(k, v);
            }
            try { localStorage.setItem('efb_sync_seeded_v1', '1'); } catch (e) {}
        }

        function syncPref(key, value) {
            const fmt = syncKeyFormat(key);
            if (!fmt) return Promise.resolve();          // device-local keys are never routed through sync
            if (fmt === 'str') value = String(value);
            const p = EFB_DB.set(key, value);            // its synchronous part writes localStorage as JSON...
            syncWriteLocal(key, value, fmt);             // ...so write the key's real format right after
            syncEnqueue(key, value);
            return Promise.resolve(p).catch(() => {});
        }

        // World-clock cities never sync on a device where the user said "No Thanks" to the world-clock backup prompt
        // (the toast promises "saved locally only"). Not asked yet: they sync like before, so a restore brings them back.
        function syncKeyAllowed(key) {
            return key !== 'efb_cities_v47' || localStorage.getItem('efb_worldclock_backup_asked') !== 'declined';
        }

        function syncEnqueue(key, value) {
            if (!syncActive() || !syncKeyAllowed(key)) return;
            const pending = syncGetPending();
            pending[key] = value;
            syncSetPending(pending);
            updateSyncStatus(navigator.onLine ? '⏳ Saving…' : '⏳ Waiting for connection', 'var(--warn)');
            clearTimeout(_syncTimer);
            _syncTimer = setTimeout(() => { flushSyncQueue(); }, SYNC_FLUSH_DELAY);
        }

        /** Send every pending change in as few requests as possible (normally ONE batched POST). */
        function flushSyncQueue() {
            clearTimeout(_syncTimer); _syncTimer = null;
            if (!syncActive() || !Object.keys(syncGetPending()).length) return Promise.resolve(true);
            if (!navigator.onLine) { updateSyncStatus('⏳ Waiting for connection', 'var(--warn)'); return Promise.resolve(false); }
            if (_syncFlushing) return _syncFlushing;
            _syncFlushing = (async () => {
                const pin = getPin();
                let lastUpdated = null;
                try {
                    for (;;) {
                        const pending = syncGetPending();
                        const keys = Object.keys(pending);
                        if (!keys.length) break;
                        const items = {}; let n = 0, bytes = 0;
                        for (const k of keys) {
                            const sz = JSON.stringify(pending[k]).length;
                            if (n >= 50 || (n > 0 && bytes + sz > 250000)) break;
                            items[k] = pending[k]; n++; bytes += sz;
                        }
                        const ac = localStorage.getItem('efb_access_code');
                        const res = await fetch('/api/settings', {
                            method: 'POST',
                            headers: ac ? { 'Content-Type': 'application/json', 'x-access-code': ac } : { 'Content-Type': 'application/json' },   // links this backup to the access code
                            body: JSON.stringify({ pin, items })
                        });
                        if (res.status === 400 || res.status === 413) {
                            // Can never succeed — drop these so they don't block everything else
                            const cur = syncGetPending(); Object.keys(items).forEach(k => delete cur[k]); syncSetPending(cur);
                            throw new Error('Rejected ' + res.status);
                        }
                        if (!res.ok) throw new Error('Save failed ' + res.status);
                        try { lastUpdated = (await res.json()).lastUpdated || lastUpdated; } catch (e) {}
                        // Remove only what was sent unchanged (edits made while in flight stay queued)
                        const cur = syncGetPending();
                        for (const k of Object.keys(items)) {
                            if (JSON.stringify(cur[k]) === JSON.stringify(items[k])) delete cur[k];
                        }
                        syncSetPending(cur);
                    }
                    updateSyncStatus('✅ Synced', 'var(--success)');
                    setLastSyncLabel(lastUpdated);
                    return true;
                } catch (e) {
                    console.warn('Cloud save failed:', e);
                    updateSyncStatus('⚠️ Sync failed — will retry', 'var(--warn)');
                    return false;
                } finally { _syncFlushing = null; }
            })();
            return _syncFlushing;
        }

        /** Apply settings fetched from the cloud. Returns true if any synced value differed locally. */
        async function syncApplyRemote(settings) {
            const pending = syncGetPending();
            let changed = false;
            for (const [key, raw] of Object.entries(settings || {})) {
                const fmt = syncKeyFormat(key);
                if (!fmt || raw == null || !syncKeyAllowed(key) || Object.prototype.hasOwnProperty.call(pending, key)) continue;
                let value = fmt === 'str' ? String(raw) : raw;
                if (key === 'efb_mins_custom' && value && typeof value === 'object') value = JSON.stringify(value);
                const local = syncReadLocal(key, fmt);
                const same = fmt === 'str' ? local === value : syncCanon(local) === syncCanon(value);
                if (same) continue;
                changed = true;
                await EFB_DB.set(key, value);
                syncWriteLocal(key, value, fmt);
            }
            return changed;
        }

        function syncCanReload() {
            const a = document.activeElement;
            if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return false;
            if (document.querySelector('.modal-overlay.active, .whatsnew-overlay.active, .whatsnew-overlay.show, #storageSetup[style*="flex"]')) return false;
            return true;
        }
        // The toast is read first (1.2 s). Someone who starts to type in that time is not reloaded away: the reload waits (5.69.2).
        function syncDoReload() { _syncNeedsReload = false; setTimeout(() => { if (syncCanReload()) location.reload(); else syncDeferReload(); }, 1200); }
        // A reload deferred by an open form or pop-up is retried every 30 s, not only on the next app switch.
        let _syncRetryTimer = null;
        function syncDeferReload() {
            _syncNeedsReload = true;
            if (_syncRetryTimer) return;
            _syncRetryTimer = setInterval(() => {
                if (!_syncNeedsReload) { clearInterval(_syncRetryTimer); _syncRetryTimer = null; return; }
                if (syncCanReload()) { clearInterval(_syncRetryTimer); _syncRetryTimer = null; syncDoReload(); }
            }, 30000);
        }

        /** Flush local edits, then pull from the cloud only if another device changed something. */
        async function syncPull() {
            if (!syncActive() || !navigator.onLine) return false;
            await flushSyncQueue();
            const pin = getPin();
            try {
                const r1 = await fetch(`/api/settings?pin=${pin}&key=_lastUpdated`);
                if (!r1.ok) return false;
                const remoteTs = (await r1.json()).value;
                if (!remoteTs) return false;
                const seen = localStorage.getItem(SYNC_PULLED_KEY);
                if (seen && !(Date.parse(remoteTs) > Date.parse(seen))) return false;
                const r2 = await fetch(`/api/settings?pin=${pin}`);
                if (!r2.ok) return false;
                const data = await r2.json();
                if (!data.found) return false;
                const changed = await syncApplyRemote(data.settings);
                try { localStorage.setItem(SYNC_PULLED_KEY, data.lastUpdated || remoteTs); } catch (e) {}
                setLastSyncLabel(data.lastUpdated || remoteTs);
                if (changed) {
                    showToast('⟳ Settings updated from another device');
                    if (syncCanReload()) syncDoReload(); else syncDeferReload();
                }
                return changed;
            } catch (e) { console.warn('Sync pull failed:', e); return false; }
        }

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') { _syncHiddenAt = Date.now(); flushSyncQueue(); return; }
            if (!syncActive()) return;
            if (_syncNeedsReload && syncCanReload()) { syncDoReload(); return; }
            const away = _syncHiddenAt ? Date.now() - _syncHiddenAt : 0;
            _syncHiddenAt = 0;
            if (away >= SYNC_AWAY_MS) syncPull(); else flushSyncQueue();
        });

        async function cloudLoad(key, fallback = null) {
            const pin = getPin();
            if (!pin || !navigator.onLine) return fallback;
            try {
                const res = await fetch(`/api/settings?pin=${pin}&key=${key}`);
                const data = await res.json();
                return data.value ?? fallback;
            } catch(e) { return fallback; }
        }

        async function cloudRestoreAll() {
            const pin = getPin();
            if (!pin || !navigator.onLine) return false;
            try {
                const res = await fetch(`/api/settings?pin=${pin}`);
                const data = await res.json();
                if (!data.found) { await syncSeedMissing({}); return false; }

                const entries = Object.entries(data.settings || {});
                if (entries.length === 0 && data.migrated) {
                    // Old backup confirmed to exist in Redis but no recoverable data —
                    // this means the account exists but settings were stored in a legacy
                    // format we can't read. Treat as a fresh cloud-linked account.
                    console.warn('[Cloud] Backup found but no recoverable data (legacy format).');
                    return 'empty';
                }

                const pending = syncGetPending();
                const other = {};
                for (const [key, value] of entries) {
                    if (syncKeyFormat(key)) continue;
                    if (Object.prototype.hasOwnProperty.call(pending, key)) continue;
                    other[key] = value;
                }
                await syncApplyRemote(data.settings);          // synced prefs: IndexedDB + localStorage (own format)
                await syncSeedMissing(data.settings);          // one-time: upload prefs the cloud doesn't have yet
                for (const [key, value] of Object.entries(other)) await EFB_DB.set(key, value);
                try { if (data.lastUpdated) localStorage.setItem(SYNC_PULLED_KEY, data.lastUpdated); } catch (e) {}
                return entries.length > 0;
            } catch(e) {
                console.warn('Cloud restore failed:', e);
                return false;
            }
        }
        
        async function deleteCloudProfile() {
            const pin = localStorage.getItem('efb_cloud_pin');
            if (!pin) return;
            if (!confirm('⚠️ Delete Cloud Backup?\n\nThis removes all your saved airports and\nsettings from the cloud permanently.\n\nYour data on this device is kept.\nYou cannot undo this.')) return;
            try {
                const res = await fetch(`/api/settings?pin=${pin}`, { method: 'DELETE' });
                if (res.ok) {
                    // Strip cloud credentials only — keep all local data
                    localStorage.removeItem('efb_cloud_pin');
                    localStorage.removeItem(SYNC_PENDING_KEY);
                    localStorage.removeItem(SYNC_PULLED_KEY);
                    localStorage.removeItem('efb_worldclock_backup');
                    localStorage.removeItem('efb_worldclock_backup_asked');
                    await EFB_DB.delete('_efb_cloud_pin');
        
                    // Switch storage mode to local (no setup screen, stays in app)
                    await Storage.setMode('local');
                    Storage.mode = 'local';
        
                    // Refresh Settings UI to show new mode
                    renderStorageModeUI();
        
                    showToast('🗑️ Cloud backup deleted — now running locally');
                } else {
                    showToast('⚠️ Delete failed. Try again.');
                }
            } catch(e) {
                showToast('⚠️ No connection. Try again.');
            }
        }

        // ================================================================
        // 3. UNIFIED STORAGE ROUTER
        // ================================================================
        const Storage = {
            mode: null,

            async init() {
                if (!EFB_DB.db) await EFB_DB.init();   // the access gate may have opened it already

                // 1. Try localStorage first (fast path)
                this.mode = localStorage.getItem('efb_storage_mode');

                // 2. If localStorage was purged by iOS, recover from IndexedDB
                if (!this.mode) {
                    const recovered = await EFB_DB.get('_efb_storage_mode');
                    if (recovered) {
                        this.mode = recovered;
                        // Restore critical keys to localStorage
                        localStorage.setItem('efb_storage_mode', recovered);
                        const pin = await EFB_DB.get('_efb_cloud_pin');
                        if (pin) localStorage.setItem('efb_cloud_pin', pin);
                        console.log('✅ Session recovered from IndexedDB');
                        return true;
                    }
                }

                // 3. Truly first launch — show setup
                if (!this.mode) { showStorageSetup(); return false; }

                // 4. Start keep-alive to prevent future purges
                this._startKeepAlive();
                return true;
            },

            _startKeepAlive() {
                // Re-write critical keys every 23h so iOS never marks them stale
                setInterval(async () => {
                    if (this.mode) {
                        localStorage.setItem('efb_storage_mode', this.mode);
                        await EFB_DB.set('_efb_storage_mode', this.mode);
                        const pin = localStorage.getItem('efb_cloud_pin');
                        if (pin) await EFB_DB.set('_efb_cloud_pin', pin);
                    }
                    const ac = localStorage.getItem('efb_access_code');
                    if (ac) await EFB_DB.set('_efb_access_code', ac);
                }, 23 * 60 * 60 * 1000); // 23 hours
            },

            async set(key, value) {
                if (syncKeyFormat(key)) return syncPref(key, value);   // queued + batched, offline-safe
                await EFB_DB.set(key, value);
            },

            async get(key, fallback = null) { return await EFB_DB.get(key, fallback); },

            async setMode(mode) {
                this.mode = mode;
                localStorage.setItem('efb_storage_mode', mode);
                // Also persist in IndexedDB for iOS resilience
                await EFB_DB.set('_efb_storage_mode', mode);
                this._startKeepAlive();
            }
        };

        function renderStorageModeUI() {
            const mode    = localStorage.getItem('efb_storage_mode');
            const pin     = localStorage.getItem('efb_cloud_pin');
            const label   = document.getElementById('storageModeLabel');
            const pinRow  = document.getElementById('cloudPinRow');
            const pinDisp = document.getElementById('cloudPinDisplay');
            if (!label) return;
            if (mode === 'cloud') {
                label.innerText = '☁️ Cloud Backup — Active';
                label.style.color = 'var(--accent)';
                if (pinRow) pinRow.style.display = 'block';
                if (pinDisp && pin) pinDisp.innerText = '•'.repeat(pin.length);
                updateLastSyncTime();
            } else {
                label.innerText = '📱 This Device Only';
                label.style.color = 'var(--success)';
                if (pinRow) pinRow.style.display = 'none';
            }
            renderReinstallCard();
        }

        // ── Reinstalling the app ──────────────────────────────────────
        // Shows the details someone needs after removing the app from the
        // Home Screen: link, access code, backup code (cloud PIN). Values are
        // read from localStorage only, masked by default, and never sent anywhere.
        const REINSTALL_LINK = 'https://metar-advanced.vercel.app';
        function _riValues() {
            const cloud = localStorage.getItem('efb_storage_mode') === 'cloud';
            return {
                link: REINSTALL_LINK,
                code: localStorage.getItem('efb_access_code') || '',
                pin:  cloud ? (localStorage.getItem('efb_cloud_pin') || '') : ''
            };
        }
        function renderReinstallCard() {
            const v = _riValues();
            const show = (id, on) => { const el = document.getElementById(id); if (el) el.style.display = on ? '' : 'none'; };
            const mask = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = '•'.repeat(Math.max(4, val.length)); };
            show('riCodeRow', !!v.code); mask('riCode', v.code);
            show('riPinRow', !!v.pin);   mask('riPin', v.pin);
            show('riStepPin', !!v.pin);
            show('riLocalWarn', !v.pin);
            ['riCodeShow', 'riPinShow'].forEach(id => { const b = document.getElementById(id); if (b) b.innerText = 'Show'; });
        }
        function revealReinstall(kind) {
            const v = _riValues();
            const val = kind === 'pin' ? v.pin : v.code;
            const el  = document.getElementById(kind === 'pin' ? 'riPin' : 'riCode');
            const btn = document.getElementById(kind === 'pin' ? 'riPinShow' : 'riCodeShow');
            if (!el || !btn) return;
            if (btn.innerText === 'Show') {
                el.innerText = val; btn.innerText = 'Hide';
                setTimeout(renderReinstallCard, 10000);
            } else renderReinstallCard();
        }
        async function copyReinstall(kind) {
            const v = _riValues();
            let text, label;
            if (kind === 'link') { text = v.link; label = 'App link'; }
            else if (kind === 'code') { text = v.code; label = 'Access code'; }
            else if (kind === 'pin') { text = v.pin; label = 'Backup code'; }
            else {
                label = 'Reinstall details';
                text = ['METAR GO — reinstall details',
                    'App link: ' + v.link,
                    v.code ? 'Access code: ' + v.code : null,
                    v.pin ? 'Backup code: ' + v.pin : 'Backup code: (Cloud Backup is off: settings are on this device only)',
                    '',
                    'Steps:',
                    '1. Open the app link in Safari.',
                    '2. Tap Share, then Add to Home Screen. Open it from the Home Screen.',
                    '3. Enter the access code.',
                    v.pin ? '4. Tap Restore Using Existing Code and enter the backup code.' : null
                ].filter(x => x !== null).join('\n');
            }
            if (!text) return;
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
                else throw new Error('no clipboard');
            } catch (e) {
                try {
                    const ta = document.createElement('textarea');
                    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
                    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
                } catch (e2) { showToast('⚠️ Could not copy'); return; }
            }
            showToast('📋 ' + label + ' copied');
        }

        async function updateLastSyncTime() {
            const pin = localStorage.getItem('efb_cloud_pin');
            if (!pin) return;
            try {
                const res  = await fetch(`/api/settings?pin=${pin}&key=_lastUpdated`);
                const data = await res.json();
                const el   = document.getElementById('lastSyncTime');
                if (!el) return;
                if (data.value) {
                    const d = new Date(data.value);
                    el.innerText = d.toLocaleString('en-GB', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
                } else { el.innerText = 'Not yet synced'; }
            } catch(e) {
                const el = document.getElementById('lastSyncTime');
                if (el) el.innerText = 'Unknown';
            }
        }

        // ================================================================
        // 4. BACKUP CODE LOGIC
        // ================================================================
        window._pinEntry = '';
        window._pinStep  = 'create'; // 'create' | 'confirm' | 'restore'
        window._pinFirst = '';

        function showStorageSetup() {
            document.getElementById('storageSetup').style.display = 'flex';
            document.getElementById('pinSetup').style.display    = 'none';
            offerLinkedBackup();
        }

        // ── Backup linked to the access code ──
        // The server remembers which Backup Code each access code's phone uses (api/settings.js), so on a new
        // phone, or after a reinstall, the backup can be restored with the access code alone.
        async function findLinkedBackup() {
            const code = localStorage.getItem('efb_access_code');
            if (!code) return null;
            try {
                const r = await fetch('/api/settings?linked=1', { headers: { 'x-access-code': code }, cache: 'no-store' });
                if (!r.ok) return null;
                const d = await r.json();
                return d && d.found && /^\d{4,6}$/.test(String(d.pin)) ? String(d.pin) : null;
            } catch (e) { return null; }
        }
        async function offerLinkedBackup() {
            const box = document.getElementById('linkedBackup');
            if (!box) return;
            box.style.display = 'none';
            const pin = await findLinkedBackup();
            if (!pin || document.getElementById('storageSetup').style.display === 'none') return;
            box.dataset.pin = pin;
            box.style.display = '';
        }
        function restoreLinkedBackup() {
            const box = document.getElementById('linkedBackup'), pin = box && box.dataset.pin;
            if (!pin) return;
            box.style.display = 'none';
            finalizePinSetup(pin);
        }
        async function forgotBackupCode() {
            const msg = document.getElementById('pinMsg'), btn = document.getElementById('pinForgotBtn');
            msg.innerText = '🔍 Looking for the backup linked to your access code...'; msg.style.color = '#8e8e93';
            if (btn) btn.disabled = true;
            const pin = await findLinkedBackup();
            if (btn) btn.disabled = false;
            if (pin) {
                msg.innerText = '✅ Found your backup!'; msg.style.color = 'var(--success)';
                setTimeout(() => finalizePinSetup(pin), 600);
            } else {
                msg.innerText = 'No backup is linked to your access code yet. Open the app once on your old phone (with Cloud Backup on), then try again, or go back and choose a new Backup Code.';
                msg.style.color = 'var(--warn)';
            }
        }
        // Tell the server this phone's backup belongs to its access code: once a day when the app opens, and
        // straight after a restore (new phones and existing users get linked without doing anything).
        async function linkBackupToAccessCode(force) {
            const pin = localStorage.getItem('efb_cloud_pin'), code = localStorage.getItem('efb_access_code');
            if (localStorage.getItem('efb_storage_mode') !== 'cloud' || !pin || !code) return;
            const stamp = pin + '|' + code + '|' + new Date().toISOString().slice(0, 10);
            if (!force && localStorage.getItem('efb_backup_linked') === stamp) return;
            try {
                const r = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-access-code': code }, body: JSON.stringify({ pin, link: true }) });
                if (r.ok) localStorage.setItem('efb_backup_linked', stamp);
            } catch (e) {}
        }
        function backToStorageSetup() {
            document.getElementById('pinSetup').style.display    = 'none';
            document.getElementById('storageSetup').style.display = 'flex';
        }

        async function chooseStorageMode(mode) {
            if (mode === 'local') {
                await Storage.setMode('local');
                document.getElementById('storageSetup').style.display = 'none';
                renderStorageModeUI();
                showToast('📱 Saved to this device only');
                initApp();
                showOnboarding();
                return;
            }
            document.getElementById('storageSetup').style.display = 'none';
            document.getElementById('pinSetup').style.display     = 'flex';
            resetPinUI('create');
        }

        function resetPinUI(step) {
            window._pinEntry = ''; window._pinStep = step; window._pinFirst = '';
            const isRestore = step === 'restore';
            document.getElementById('pinIcon').innerText    = isRestore ? '🔄' : '☁️';
            document.getElementById('pinTitle').innerText   = isRestore ? 'Restore Cloud Backup' : 'Set Up Cloud Backup';
            document.getElementById('pinSubtitle').innerHTML = isRestore
                ? 'Enter the Backup Code you created on your other device.'
                : 'Create a 4-6 digit Backup Code to save your airports and settings to the cloud.';
            document.getElementById('privacyNote').style.display   = isRestore ? 'none' : 'block';
            document.getElementById('restoreSection').style.display = isRestore ? 'none' : 'block';
            const forgot = document.getElementById('pinForgotBtn');
            if (forgot) forgot.style.display = isRestore && localStorage.getItem('efb_access_code') ? 'block' : 'none';
            document.getElementById('pinMsg').innerText      = isRestore ? 'Enter your Backup Code' : 'Enter 4-6 digits';
            document.getElementById('pinMsg').style.color    = '#8e8e93';
            document.getElementById('pinConfirmBtn').style.display = 'none';
            updatePinDots(0);
        }

        function switchToRestoreMode() { resetPinUI('restore'); }

        function updatePinDots(count) {
            [0,1,2,3,4,5].forEach(i => {
                const dot = document.getElementById(`dot_${i}`);
                if (!dot) return;
                if (i < count)      { dot.classList.add('filled'); dot.style.opacity = '1'; }
                else if (i < 4)     { dot.classList.remove('filled'); dot.style.opacity = '1'; }
                else                { dot.classList.remove('filled'); dot.style.opacity = count >= i ? '1' : '0.3'; }
            });
            const confirmBtn = document.getElementById('pinConfirmBtn');
            if (count >= 4) {
                confirmBtn.style.display = 'block';
                confirmBtn.innerText = window._pinStep === 'confirm' ? 'Confirm Code →' :
                                       window._pinStep === 'restore' ? 'Restore →' : 'Continue →';
            } else { confirmBtn.style.display = 'none'; }
        }

        function pinPadPress(val) {
            if (val === '⌫') { window._pinEntry = window._pinEntry.slice(0, -1); updatePinDots(window._pinEntry.length); return; }
            if (window._pinEntry.length >= 6) return;
            window._pinEntry += val;
            updatePinDots(window._pinEntry.length);
        }

        // Returns true if this PIN already has cloud backup data (so user is warned before overwriting)
        async function checkCodeAvailability(pin) {
            try {
                const res  = await fetch(`/api/settings?pin=${pin}`);
                const data = await res.json();
                return data.found === true;
            } catch(e) {
                return false; // fail open — don't block new backup creation on network errors
            }
        }

        async function submitPinEntry() {
            const entered = window._pinEntry;
            const msg = document.getElementById('pinMsg');
            if (entered.length < 4) { msg.innerText = '⚠️ Enter at least 4 digits'; msg.style.color = 'var(--warn)'; return; }

            if (window._pinStep === 'create') {
                window._pinFirst = entered; window._pinEntry = ''; window._pinStep = 'confirm';
                document.getElementById('pinTitle').innerText    = 'Confirm Backup Code';
                document.getElementById('pinSubtitle').innerHTML = 'Enter your Backup Code again to confirm.';
                setTimeout(() => { updatePinDots(0); msg.innerText = 'Re-enter your Backup Code'; msg.style.color = '#8e8e93'; }, 200);

            } else if (window._pinStep === 'confirm') {
                if (entered === window._pinFirst) {
                    msg.innerText = '🔍 Checking availability...'; msg.style.color = '#8e8e93';
                    const inUse = await checkCodeAvailability(entered);
                    if (inUse) {
                        msg.innerText = '';
                        const warningDiv = document.createElement('div');
                        warningDiv.style.cssText = `background:rgba(255,159,10,0.12);border:1px solid rgba(255,159,10,0.4);border-radius:10px;padding:14px;margin:0 0 16px 0;text-align:center;max-width:260px;`;
                        warningDiv.id = 'codeWarning';
                        warningDiv.innerHTML = `
                            <div style="color:#ff9f0a;font-weight:800;margin-bottom:6px;font-size:13px;">⚠️ Code Already In Use</div>
                            <div style="color:var(--sub-text);font-size:12px;line-height:1.6;margin-bottom:12px;">
                                This Backup Code already has saved data.<br>Choose a different code or restore the existing backup instead.
                            </div>
                            <div style="display:flex;gap:8px;justify-content:center;">
                                <button onclick="dismissCodeWarning()" style="background:#333;border:1px solid #555;color:#fff;padding:8px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">Choose Different</button>
                                <button onclick="restoreExistingInstead('${entered}')" style="background:var(--accent);border:none;color:var(--th-on-accent, #fff);padding:8px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">Restore Instead</button>
                            </div>`;
                        const numpad = document.querySelector('#pinSetup > div[style*="grid-template-columns"]');
                        if (numpad) numpad.before(warningDiv);
                    } else {
                        msg.innerText = '✅ Backup Code confirmed!'; msg.style.color = 'var(--success)';
                        setTimeout(() => finalizePinSetup(entered), 600);
                    }
                } else {
                    msg.innerText = '❌ Codes did not match. Try again.'; msg.style.color = 'var(--danger)';
                    window._pinEntry = ''; window._pinFirst = ''; window._pinStep = 'create';
                    document.getElementById('pinTitle').innerText    = 'Set Up Cloud Backup';
                    document.getElementById('pinSubtitle').innerHTML = 'Create a 4-6 digit Backup Code to save your airports and settings to the cloud.';
                    setTimeout(() => { updatePinDots(0); msg.innerText = 'Enter 4-6 digits'; msg.style.color = '#8e8e93'; }, 1500);
                }

            } else if (window._pinStep === 'restore') {
                msg.innerText = '🔍 Looking up your backup...'; msg.style.color = '#8e8e93';
                const confirmBtn = document.getElementById('pinConfirmBtn');
                confirmBtn.disabled = true; confirmBtn.innerText = 'Checking...';
                try {
                    const res  = await fetch(`/api/settings?pin=${entered}`);
                    const data = await res.json();
                    if (data.found) {
                        msg.innerText = '✅ Backup found!'; msg.style.color = 'var(--success)';
                        setTimeout(() => finalizePinSetup(entered), 600);
                    } else {
                        msg.innerText = '❌ No backup found for this code.'; msg.style.color = 'var(--danger)';
                        window._pinEntry = ''; confirmBtn.disabled = false;
                        setTimeout(() => { updatePinDots(0); msg.innerText = 'Enter your Backup Code'; msg.style.color = '#8e8e93'; confirmBtn.innerText = 'Restore →'; }, 2000);
                    }
                } catch(e) {
                    msg.innerText = '⚠️ No connection. Check internet.'; msg.style.color = 'var(--warn)';
                    window._pinEntry = ''; confirmBtn.disabled = false; confirmBtn.innerText = 'Restore →';
                    setTimeout(() => { updatePinDots(0); msg.innerText = 'Enter your Backup Code'; msg.style.color = '#8e8e93'; }, 2000);
                }
            }
        }

        function dismissCodeWarning() {
            document.getElementById('codeWarning')?.remove();
            resetPinUI('create');
            const msg = document.getElementById('pinMsg');
            msg.innerText = '⚠️ Choose a different code'; msg.style.color = 'var(--warn)';
            setTimeout(() => { msg.innerText = 'Enter 4-6 digits'; msg.style.color = '#8e8e93'; }, 2500);
        }

        async function restoreExistingInstead(code) {
            document.getElementById('codeWarning')?.remove();
            const msg = document.getElementById('pinMsg');
            msg.innerText = '☁️ Restoring your backup...'; msg.style.color = 'var(--accent)';
            setTimeout(() => finalizePinSetup(code), 600);
        }

        async function finalizePinSetup(pin) {
            localStorage.setItem('efb_cloud_pin', pin);
            localStorage.removeItem(SYNC_PENDING_KEY);
            localStorage.removeItem(SYNC_PULLED_KEY);
            await EFB_DB.set('_efb_cloud_pin', pin);
            await Storage.setMode('cloud');
            const restored = await cloudRestoreAll();
            linkBackupToAccessCode(true);   // not awaited: a new, still-empty backup links on its first save instead
            document.getElementById('pinSetup').style.display    = 'none';
            document.getElementById('storageSetup').style.display = 'none';
            if (restored === true) {
                showToast('☁️ Backup restored successfully!');
                sessionStorage.setItem('_efb_just_restored', '1');
            } else if (restored === 'empty') {
                showToast('☁️ Cloud linked — no prior data found');
            } else {
                showToast('✅ Cloud Backup activated!');
            }
            initApp();
            if (!restored) showOnboarding();
        }

        // ================================================================
        // 5. API USAGE MONITORING
        // ================================================================
        // HTML escape helper to prevent XSS in dynamic content
        function escHtml(s) {
            return String(s == null ? '' : s)
                .replace(/&/g,'&amp;').replace(/</g,'&lt;')
                .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
        }

        // "My API usage" sheet: read-only personal usage for every user, plus an
        // optional admin preview that shows hidden tools. The password is only
        // sent once to verify it and is never kept (memory, DOM or storage).
        // Note: hidden-tool visibility is cosmetic; the server enforces nothing here.
        const _adminPreview = (() => {
            let on = false;
            return {
                on: () => on,
                set: () => { on = true; },
                clear: () => { on = false; },
            };
        })();

        function _getAccessCode() {
            try { return localStorage.getItem('efb_access_code') || ''; } catch (e) { return ''; }
        }

        // Remember which weather source this account uses (read by refreshMultiData to batch METARs).
        function _noteDataSource(u) {
            try { if (u && u.authenticated) window._efbDataSource = (u.data_source === 'awc') ? 'awc' : 'avwx'; } catch (e) {}
        }

        function _fmtInt(n) { return (Number(n) || 0).toLocaleString(); }

        function renderMyUsageSheet(u, st) {
            const el = document.getElementById('apiStatsContent');
            if (!el) return;
            const row = (k, v) => `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #2a2a2c;font-size:13px;"><span style="color:var(--sub-text);">${k}</span><span style="font-weight:700;color:#fff;">${v}</span></div>`;
            let html = '';
            if (st && st.maintenance) {
                html += `<div id="myUsageMaint" style="padding:10px 12px;border-radius:10px;background:rgba(255,159,10,0.12);border:1px solid rgba(255,159,10,0.3);color:var(--warn);font-weight:700;font-size:13px;margin-bottom:14px;">🔧 App is in maintenance mode</div>`;
            } else if (st) {
                html += `<div id="myUsageMaint" style="font-size:12px;color:var(--success);margin-bottom:14px;">✅ App status: operational</div>`;
            }
            if (!u || !u.authenticated) {
                html += `<div id="myUsageNoCode" style="padding:24px;text-align:center;color:var(--sub-text);font-size:13px;">Sign in with your access code to see your usage.</div>`;
            } else {
                const used = Number(u.hourly?.used) || 0, limit = Number(u.hourly?.limit) || 0;
                const pct = Math.max(0, Math.min(100, Number(u.hourly?.pct) || 0));
                const col = pct >= 85 ? 'var(--danger)' : pct >= 60 ? 'var(--warn)' : 'var(--success)';
                const d = u.daily || {};
                const hasSplit = d.cached != null || d.avwx != null;
                const isAwc = u.data_source === 'awc';
                const mins = u.hourly?.resets_in_ms != null ? Math.max(1, Math.ceil(u.hourly.resets_in_ms / 60000)) : null;
                html += `
                    <div style="background:#1c1c1e;border:1px solid #333;border-radius:12px;padding:16px;margin-bottom:14px;">
                        <div style="font-size:12px;color:var(--sub-text);text-transform:uppercase;letter-spacing:1px;margin-bottom:6px;">This hour</div>
                        <div id="myUsageHour" style="font-size:26px;font-weight:800;color:#fff;">${_fmtInt(used)} <span style="font-size:15px;color:var(--sub-text);">/ ${_fmtInt(limit)}</span></div>
                        <div style="height:6px;background:#222;border-radius:3px;overflow:hidden;margin:10px 0 6px;"><div id="myUsageBar" style="height:100%;width:${pct}%;background:${col};"></div></div>
                        <div style="font-size:12px;color:var(--sub-text);">${pct}% of your hourly limit${mins != null ? ` · resets in ${mins} min` : ''}</div>
                    </div>
                    <div style="background:#1c1c1e;border:1px solid #333;border-radius:12px;padding:4px 16px;margin-bottom:14px;">
                        <div id="myUsageSource">${row('Data source', isAwc ? 'AWC (beta)' : 'AVWX')}</div>
                        <div id="myUsageToday">${row('Served today', _fmtInt(d.used))}</div>
                        ${hasSplit ? row('From cache', _fmtInt(d.cached)) + row('From AVWX', _fmtInt(d.avwx)) : ''}
                        ${d.awc != null && (isAwc || d.awc > 0) ? `<div id="myUsageAwc">${row('From AWC today', _fmtInt(d.awc))}</div>` : ''}
                        ${d.blocked != null ? `<div id="myUsageBlocked">${row('Blocked today', _fmtInt(d.blocked))}</div>` : ''}
                    </div>
                    <div style="font-size:12px;color:var(--sub-text);margin-bottom:14px;">Counters are UTC-based and reset daily${u.error ? ' · usage temporarily unavailable' : ''}.</div>`;
            }
            el.innerHTML = html;
        }

        async function openApiStatsModal() {
            const modal = document.getElementById('apiStatsModal');
            if (!modal) return;
            modal.classList.add('active');
            _refreshAdminPreviewUi();
            const el = document.getElementById('apiStatsContent');
            if (el) el.innerHTML = `<div style="text-align:center;padding:30px;color:var(--sub-text);">⏳ Loading...</div>`;
            const code = _getAccessCode();
            const [u, st] = await Promise.all([
                code ? fetch('/api/my-usage', { headers: { 'x-access-code': code }, cache: 'no-store' })
                            .then(r => r.ok ? r.json() : null).catch(() => null)
                     : Promise.resolve(null),
                fetch('/api/status', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null),
            ]);
            _noteDataSource(u);
            renderMyUsageSheet(u, st);
        }

        function closeApiStatsModal() {
            document.getElementById('apiStatsModal')?.classList.remove('active');
        }

        function _refreshAdminPreviewUi() {
            const on = _adminPreview.on();
            const q = id => document.getElementById(id);
            if (q('adminPreviewChip')) q('adminPreviewChip').style.display = on ? 'flex' : 'none';
            if (q('adminPreviewOpenBtn')) q('adminPreviewOpenBtn').style.display = on ? 'none' : '';
            if (on && q('adminPreviewForm')) q('adminPreviewForm').style.display = 'none';
        }

        function toggleAdminPreviewForm() {
            const f = document.getElementById('adminPreviewForm');
            if (!f) return;
            const show = f.style.display === 'none';
            f.style.display = show ? 'block' : 'none';
            if (show) document.getElementById('adminPreviewPwd')?.focus();
        }

        async function unlockAdminPreview() {
            const input = document.getElementById('adminPreviewPwd');
            const msg   = document.getElementById('adminPreviewMsg');
            const btn   = document.getElementById('adminPreviewGo');
            const password = input ? input.value : '';
            if (!password) { if (msg) msg.textContent = '⚠️ Enter the admin password'; return; }
            if (btn) btn.disabled = true;
            if (msg) { msg.textContent = 'Checking...'; msg.style.color = '#8e8e93'; }
            try {
                const res = await fetch('/api/api-stats', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ password })
                });
                if (res.status === 401) {
                    if (msg) { msg.textContent = '❌ Incorrect password'; msg.style.color = 'var(--danger)'; }
                } else if (res.status === 429) {
                    if (msg) { msg.textContent = '⏳ Too many attempts — try again later'; msg.style.color = 'var(--warn)'; }
                } else if (res.ok) {
                    _adminPreview.set();
                    window._isAdminSession = true;
                    if (typeof applyToolVisibility === 'function') applyToolVisibility();
                    if (typeof applyThemeVisibility === 'function') applyThemeVisibility();
                    if (msg) msg.textContent = '';
                    _refreshAdminPreviewUi();
                } else {
                    if (msg) { msg.textContent = `⚠️ Error (HTTP ${res.status})`; msg.style.color = 'var(--warn)'; }
                }
            } catch (e) {
                if (msg) { msg.textContent = '⚠️ Network error'; msg.style.color = 'var(--warn)'; }
            }
            if (input) input.value = '';
            if (btn) btn.disabled = false;
        }

        function exitAdminPreview() {
            _adminPreview.clear();
            window._isAdminSession = false;
            if (typeof applyToolVisibility === 'function') applyToolVisibility();
            if (typeof applyThemeVisibility === 'function') applyThemeVisibility();
            const msg = document.getElementById('adminPreviewMsg');
            if (msg) msg.textContent = '';
            _refreshAdminPreviewUi();
        }

        // Fetch the user's personal API usage (per-access-code hourly + daily
        // counters that get incremented by /api/weather and /api/atis) and
        // render it as a chip on the dashboard. Lets the user see how close
        // they are to the per-user hourly rate-limit ceiling so they can
        // pace themselves.
        let _usageRefreshInterval = null;
        async function updateMyUsageChip() {
            const chip = document.getElementById('usageChip');
            const fill = document.getElementById('usageChipFill');
            const text = document.getElementById('usageChipText');
            if (!chip || !fill || !text) return;
            try {
                const accessCode = localStorage.getItem('efb_access_code');
                const headers = {};
                if (accessCode) headers['x-access-code'] = accessCode;
                const pr   = fetch('/api/my-usage', { headers, cache: 'no-store' });
                window._efbDataSourcePromise = pr.catch(() => null);
                const res  = await pr;
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                _noteDataSource(data);
                if (!data.authenticated) { chip.style.display = 'none'; return; }
                const used  = data.hourly?.used  ?? 0;
                const limit = data.hourly?.limit ?? 1000;
                const pct   = data.hourly?.pct   ?? 0;
                fill.style.width = `${pct}%`;
                // Tint the fill based on consumption: green < 60 %, amber < 85 %, red beyond.
                fill.style.background = pct >= 85 ? 'var(--danger)'
                                       : pct >= 60 ? 'var(--warn)'
                                       : 'var(--success)';
                text.innerText = `${used} / ${limit} hr`;
                chip.title = `Per-user hourly limit. Daily total today: ${data.daily?.used ?? 0}. Resets at the top of the next UTC hour.`;
                chip.style.display = '';
            } catch(e) {
                console.warn('[my-usage] fetch failed:', e.message);
                chip.style.display = 'none';
            }
        }
        function startUsageChipPolling() {
            // Refresh the chip every 5 min while the dashboard tab is visible (was 60 s: each read is a Redis command on the free tier).
            if (_usageRefreshInterval) return;
            updateMyUsageChip();
            _usageRefreshInterval = setInterval(() => { if (document.visibilityState === 'visible') updateMyUsageChip(); }, 300000);
        }
        function stopUsageChipPolling() {
            if (_usageRefreshInterval) { clearInterval(_usageRefreshInterval); _usageRefreshInterval = null; }
        }

        async function updateApiQuickStats() {
            const label = document.getElementById('apiStatusLabel');
            if (!label) return;
            const set = (txt, col) => { label.innerText = txt; label.style.color = col; };
            try {
                const res = await fetch('/api/status', { cache: 'no-store' });
                if (!res.ok) throw new Error(`${res.status}`);
                const st = await res.json();
                if (st && st.maintenance) { set('🔧 Maintenance', 'var(--warn)'); return; }
                const code = _getAccessCode();
                if (!code) { set('Sign-in needed', 'var(--sub-text)'); return; }
                const ur = await fetch('/api/my-usage', { headers: { 'x-access-code': code }, cache: 'no-store' });
                const u = ur.ok ? await ur.json() : null;
                _noteDataSource(u);
                if (!u || !u.authenticated) { set('Sign-in needed', 'var(--sub-text)'); return; }
                const used = Number(u.hourly?.used) || 0, limit = Number(u.hourly?.limit) || 0;
                const pct = Number(u.hourly?.pct) || 0;
                set(`${used} / ${limit} this hour`, pct >= 85 ? 'var(--danger)' : pct >= 60 ? 'var(--warn)' : 'var(--success)');
            } catch(e) {
                set('⚠️ API unreachable', 'var(--warn)');
            }
        }

        function toggleShowCode() {
            const display = document.getElementById('cloudPinDisplay');
            const btn     = document.getElementById('showCodeBtn');
            const pin     = localStorage.getItem('efb_cloud_pin') || '';
            if (btn.innerText === 'Show') {
                display.innerText = pin; btn.innerText = 'Hide';
                setTimeout(() => { display.innerText = '•'.repeat(pin.length); btn.innerText = 'Show'; }, 5000);
            } else { display.innerText = '•'.repeat(pin.length); btn.innerText = 'Show'; }
        }

        // ================================================================
        // 6. GLOBAL STATE
        // ================================================================
        let currentWind     = { dir: null, spd: 0, gust: 0, none: true };   // dir: degrees TRUE | 'VRB' | null (not reported); none: no wind group at all
        let currentMetar    = { temp: null, alt: null, altUnit: 'hPa' };   // null = not reported (no 15 °C / 1013 stand-ins)
        let stationData     = null;
        let stationSunTimes = null;
        let useMetric       = true;
        let tafDataCache    = null;
        let tafUnitsCache   = {};
        let lastMetarObj    = null;
        let meteoDataCache  = null;
        let omDetailsIdx    = 0;
        let cityList        = [];
        let stationOffsetSec = 0;
        let showLocalSun     = false;
        // ── Display time zone (5.36.0) ──────────────────────────────────────
        // efb_time_zone: 'utc' (default) | 'airport' | 'device'. Every clock time on screen goes through
        // these helpers so it carries its zone: 14:30Z (UTC), 22:30L (airport local), 22:30 GMT+8 (phone).
        // Airport local uses the IANA zone Open-Meteo returns (stationTzName, so DST is right across the
        // day); until it loads, the offset if known, else UTC marked Z. Shared / printed briefings stay UTC.
        let stationTzName = '';
        const _tzFmtCache = {};
        function tzMode() { const v = localStorage.getItem('efb_time_zone'); return v === 'airport' || v === 'device' ? v : 'utc'; }
        function _tzFmt(zone) {
            const k = zone || '_device';
            if (!_tzFmtCache[k]) _tzFmtCache[k] = new Intl.DateTimeFormat('en-US', { timeZone: zone || undefined, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' });
            return _tzFmtCache[k];
        }
        /** Zone in effect now: { mode, suffix, label } — airport mode falls back to UTC until the airport zone is known. */
        function tzEffective() {
            const m = tzMode();
            if (m === 'airport') {
                if (stationTzName) { try { _tzFmt(stationTzName); return { mode: 'airport', suffix: 'L', iana: stationTzName, label: 'Airport local' }; } catch (e) { /* unknown zone name */ } }
                if (typeof meteoDataCache !== 'undefined' && meteoDataCache) return { mode: 'airport', suffix: 'L', iana: '', label: 'Airport local' };
                return { mode: 'utc', suffix: 'Z', label: 'UTC (airport time zone not loaded yet)', pending: true };
            }
            if (m === 'device') {
                let ab = '';
                try { ab = (new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(new Date()).find(p => p.type === 'timeZoneName') || {}).value || ''; } catch (e) {}
                return { mode: 'device', suffix: ab ? ' ' + ab : 'LT', label: 'Phone time' };
            }
            return { mode: 'utc', suffix: 'Z', label: 'UTC' };
        }
        /** Calendar parts of ms in the zone in effect: { y, mo (1-12), d, h, mi, wd (0=Sun) }. */
        function tzParts(ms, eff) {
            eff = eff || tzEffective();
            const dt = new Date(ms);
            if (eff.mode === 'utc' || (eff.mode === 'airport' && !eff.iana)) {
                const x = eff.mode === 'utc' ? dt : new Date(ms + (stationOffsetSec || 0) * 1000);
                return { y: x.getUTCFullYear(), mo: x.getUTCMonth() + 1, d: x.getUTCDate(), h: x.getUTCHours(), mi: x.getUTCMinutes(), wd: x.getUTCDay() };
            }
            if (eff.mode === 'device') return { y: dt.getFullYear(), mo: dt.getMonth() + 1, d: dt.getDate(), h: dt.getHours(), mi: dt.getMinutes(), wd: dt.getDay() };
            const o = {}; _tzFmt(eff.iana).formatToParts(dt).forEach(p => { o[p.type] = p.value; });
            return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday) };
        }
        /** Offset of the zone in effect from UTC at ms, in minutes (e.g. +480 for Taipei). */
        function tzOffsetMin(ms, eff) {
            const p = tzParts(ms, eff);
            return Math.round((Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - Math.floor(ms / 60000) * 60000) / 60000);
        }
        const _p2 = n => String(n).padStart(2, '0');
        /** "14:30Z" / "22:30L" / "22:30 GMT+8". opts: { suffix:false } drops the zone, { sep:'' } gives 1430Z. */
        function fmtHM(ms, opts) {
            opts = opts || {}; const eff = opts.eff || tzEffective(), p = tzParts(ms, eff);
            return `${_p2(p.h)}${opts.sep == null ? ':' : opts.sep}${_p2(p.mi)}${opts.suffix === false ? '' : eff.suffix}`;
        }
        /** Hour only, "14" (axis ticks; show tzSuffix() once in the axis label). */
        function fmtHH(ms, eff) { return _p2(tzParts(ms, eff).h); }
        function tzSuffix() { return tzEffective().suffix; }
        /** Day name in the zone in effect ("Fri"). */
        function fmtDay(ms, eff) { return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][tzParts(ms, eff).wd]; }
        /** "DD/MM HH:MM" + suffix (TAF issue time style). */
        function fmtDMHM(ms, eff) { eff = eff || tzEffective(); const p = tzParts(ms, eff); return `${_p2(p.d)}/${_p2(p.mo)} ${_p2(p.h)}:${_p2(p.mi)}${eff.suffix}`; }
        /** Typed time of day (minutes after midnight, in the zone in effect) → epoch ms of its next occurrence at or after refMs
         *  (or today's, when sameDay is true). Handles DST by correcting with the zone offset at the result. */
        function tzMsFromMinutes(mins, refMs, sameDay) {
            refMs = refMs == null ? Date.now() : refMs;
            const eff = tzEffective(), p = tzParts(refMs, eff);
            let guess = Date.UTC(p.y, p.mo - 1, p.d, 0, 0) + mins * 60000;
            for (let i = 0; i < 2; i++) guess = Date.UTC(p.y, p.mo - 1, p.d, 0, 0) + mins * 60000 - tzOffsetMin(guess, eff) * 60000;
            if (!sameDay && guess < refMs - 60000) { const g2 = guess + 86400000; return g2 - (tzOffsetMin(g2, eff) - tzOffsetMin(guess, eff)) * 60000; }
            return guess;
        }
        function setTimeZonePref(v) {
            if (!['utc', 'airport', 'device'].includes(v)) return;
            syncPref('efb_time_zone', v);
            if (typeof showLocalTime !== 'undefined') showLocalTime = false; showLocalSun = false;
            tzRefresh();
        }
        /** Redraw what shows clock times after the zone changes (each call guarded: not every view exists). */
        function tzRefresh() {
            const call = f => { try { if (typeof window[f] === 'function') window[f](); } catch (e) { console.warn('[tz]', f, e); } };
            ['updateClock', 'renderTimeZonePicker', 'updateSunDisplay', 'renderLikelyRunway', 'renderGoNoGo', 'renderMos', '_routeRenderPanel', '_mapUpdateBar', 'renderOfficialWarnings'].forEach(call);
            try { if (window._lastTafObj && typeof renderTaf === 'function') renderTaf(window._lastTafObj); } catch (e) { console.warn('[tz] taf', e); }
            if (typeof spellTell === 'function') spellTell('taf');
            try { if (typeof meteoDataCache !== 'undefined' && meteoDataCache) { drawMeteogram(meteoDataCache); drawMeteogram2(meteoDataCache); } } catch (e) { console.warn('[tz] trend', e); }
            try { if (typeof lastMetarObj !== 'undefined' && lastMetarObj && typeof renderMetar === 'function') renderMetar(lastMetarObj); } catch (e) { console.warn('[tz] metar', e); }
        }
        function renderTimeZonePicker() {
            const box = document.getElementById('tzBody'), cur = document.getElementById('tzCur');
            const m = tzMode(), eff = tzEffective();
            const names = { utc: 'UTC (Zulu)', airport: 'Airport local', device: 'Phone time' };
            if (cur) cur.textContent = names[m];
            const fold = document.getElementById('tzFold');
            if (!box || (fold && !fold.open)) return;
            const now = Date.now(), ex = e => fmtHM(now, { eff: e });
            const opts = [['utc', 'UTC', ex({ mode: 'utc', suffix: 'Z' })], ['airport', 'Airport', m === 'airport' && eff.mode === 'airport' ? ex(eff) : 'local · L'], ['device', 'Phone', ex({ mode: 'device', suffix: '' })]];
            let html = `<div class="la-modes rw-seg" role="radiogroup">${opts.map(([v, t, sub]) => `<button type="button" class="la-mode${m === v ? ' on' : ''}" role="radio" aria-checked="${m === v}" data-v="${v}" onclick="setTimeZonePref(this.dataset.v)"><b>${t}</b><small>${sub}</small></button>`).join('')}</div>`;
            if (eff.pending) html += `<div class="rw-blocked">Airport local starts once an airport's weather loads (it brings the airport's time zone). Until then times show in UTC, marked Z.</div>`;
            box.innerHTML = html;
        }

        const CLOUD_ICON_PATH = "M25 15C25 10.58 21.42 7 17 7C16.5 7 16 7.05 15.54 7.15C14.73 4.19 12.06 2 9 2C5.13 2 2 5.13 2 9C2 9.17 2 9.35 2.03 9.5C0.84 10.19 0 11.5 0 13C0 15.21 1.79 17 4 17H25C27.76 17 30 14.76 30 12C30 9.24 27.76 7 25 7V15Z";

        // ================================================================
        // UNIT PREFERENCES & DASHBOARD CARD STYLE
        // ================================================================
        
        function getVisUnit()      { return localStorage.getItem('efb_vis_unit')        || 'sm'; }
        function getTempUnit()     { return localStorage.getItem('efb_temp_unit')       || 'c';  }
        function getDashCardStyle(){ return localStorage.getItem('efb_dash_card_style') || 'raw'; }
        function getDashGroupMode(){ return localStorage.getItem('efb_dash_group_mode') || 'none'; }
        
        /**
         * Normalise an AVWX wind speed/gust value to knots.
         * AVWX returns wind in 'kt', 'm_s', or 'km_h' depending on airport.
         * @param {number} value - raw value from d.wind_speed.value / d.wind_gust.value
         * @param {string} [unit] - from d.units?.wind_speed ('kt'|'m_s'|'km_h'), default 'kt'
         */
        function windToKt(value, unit) {
            if (value == null) return null;
            switch (String(unit || 'kt').toLowerCase().replace(/[\s/_-]/g, '')) {   // 'm_s', 'm/s', 'mps', 'km_h', 'km/h', 'kph', 'kmh'
                case 'ms': case 'mps':              return Math.round(value * 1.94384);
                case 'kmh': case 'kph':             return Math.round(value / 1.852);
                case 'mph':                         return Math.round(value / 1.15078);
                default:                            return value;
            }
        }

        /**
         * Normalise an AVWX visibility value to statute miles.
         * AVWX returns visibility in 'sm', 'm', or 'km' depending on the airport.
         * @param {number} value  - raw value from d.visibility.value
         * @param {string} [unit] - from d.units?.visibility ('sm'|'m'|'km'), default 'sm'
         */
        function visToSM(value, unit) {
            if (value == null) return null;
            switch ((unit || 'sm').toLowerCase()) {
                case 'm':  return value / 1609.34;
                case 'km': return value / 1.60934;
                default:   return value;             // already sm
            }
        }

        /**
         * Runway heading for one runway end, in the frame evaluateAgainstMins / the wind rose use
         * (magnetic = true - magVar, magVar east-positive).
         * Uses the station's real true heading (AWC data: true_heading1/2) only when it agrees with the
         * runway number within 15 deg; otherwise falls back to number x 10 ('estimate').
         * @returns {{magnetic:number, trueHdg:number, source:'data'|'estimate'}}
         */
        function runwayHeadingFor(ident) {
            const id  = String(ident == null ? '' : ident);
            const est = parseInt(id.replace(/\D/g, '')) * 10;
            const mv  = (typeof getMagVar === 'function') ? getMagVar().value : 0;
            const sd  = (typeof stationData !== 'undefined' && stationData) ? stationData : null;
            if (sd && Array.isArray(sd.runways) && id) {
                const up = id.toUpperCase();
                for (const r of sd.runways) {
                    if (!r) continue;
                    const t = String(r.ident1 || '').toUpperCase() === up ? r.true_heading1
                            : String(r.ident2 || '').toUpperCase() === up ? r.true_heading2 : undefined;
                    if (t == null || t === '' || !isFinite(Number(t))) continue;
                    const th = ((Number(t) % 360) + 360) % 360;
                    let d = Math.abs((th - mv) - est) % 360;
                    if (d > 180) d = 360 - d;
                    if (d <= 15) return { magnetic: th - mv, trueHdg: th, source: 'data' };
                    break;
                }
            }
            return { magnetic: est, trueHdg: est + mv, source: 'estimate' };
        }

        /**
         * Evaluate one set of conditions against a personal-minimums profile.
         * cond = {ceilFt, visSM, steady, gust, dirTrue (number | 'VRB' | null)}
         * Returns {violations: [string], over: [{k, v, lim}], xw}. Strings match what checkMins always showed;
         * over has the same entries in the same order as numbers (k: ceil | vis | steady | peak | gust | xw).
         * opts.vrbConservative: for forecasts, treat VRB wind as full crosswind (= peak wind).
         */
        function evaluateAgainstMins(cond, mins, rwyIdent, opts) {
            const c = cond || {};
            const ceil = c.ceilFt != null ? c.ceilFt : 9999;
            const vis = c.visSM != null ? c.visSM : 10;
            const steady = c.steady || 0;
            const gust = c.gust || 0;
            const gustFactor = gust > 0 ? (gust - steady) : 0;
            const peak = Math.max(steady, gust);
            let xw = 0;
            let xwKnown = true;
            if (rwyIdent) {
                if (typeof c.dirTrue === 'number' && isFinite(c.dirTrue)) {
                    const mv = getMagVar().value;
                    const rwyHdg = runwayHeadingFor(rwyIdent).magnetic;
                    const diff = (c.dirTrue - mv - rwyHdg) * (Math.PI / 180);
                    xw = Math.abs(Math.sin(diff) * (gust > 0 ? gust : steady));
                } else if (c.dirTrue === 'VRB' && peak > 0 && opts && opts.vrbConservative) {
                    xw = peak;
                } else {
                    xwKnown = false;
                }
            }
            const violations = [], over = [];
            const hit = (k, v, lim, txt) => { violations.push(txt); over.push({ k, v, lim }); };
            if (ceil < mins.minCeil) hit('ceil', ceil, mins.minCeil, `Ceiling ${ceil}ft < ${mins.minCeil}ft`);
            if (vis < mins.minVis) hit('vis', vis, mins.minVis, `Visibility ${+vis.toFixed(2)}SM < ${mins.minVis}SM`);   // 3000 m = 1.86SM, not 1.8641182…
            if (steady > mins.maxSteady) hit('steady', steady, mins.maxSteady, `Steady wind ${Math.round(steady)}kt > ${mins.maxSteady}kt`);
            if (peak > mins.maxPeak) hit('peak', peak, mins.maxPeak, `Peak wind ${Math.round(peak)}kt > ${mins.maxPeak}kt`);
            if (gustFactor > mins.maxGust) hit('gust', gustFactor, mins.maxGust, `Gust factor ${Math.round(gustFactor)}kt > ${mins.maxGust}kt`);
            if (rwyIdent && xwKnown && xw > mins.maxXW) hit('xw', xw, mins.maxXW, `Crosswind ${Math.round(xw)}kt > ${mins.maxXW}kt`);
            return { violations, over, xw, xwEvaluated: !!rwyIdent && xwKnown };   // xwEvaluated false: no runway, or VRB / unknown direction (xw is then 0, not a measurement)
        }

        // Fields one TAF period explicitly states (null = not stated). strictFrom: a complete FROM
        // group with visibility but no cloud means clear sky, not "unchanged". So does CAVOK, NSC or SKC in any group (5.71.0).
        function _tafOwn(p, strictFrom, unit, windUnit) {
            const r = { wind: null, vis: null, ceil: null };
            if (p.wind_speed && p.wind_speed.value != null) {
                const d = p.wind_direction ? p.wind_direction.value : null;
                r.wind = { dir: d, spd: windToKt(p.wind_speed.value || 0, windUnit) || 0, gust: windToKt((p.wind_gust && p.wind_gust.value) || 0, windUnit) || 0 };
            }
            if (p.visibility && p.visibility.value != null) r.vis = visToSM(p.visibility.value, unit);
            const cl = Array.isArray(p.clouds) ? p.clouds : [];
            if (cl.length) {
                const lay = cl.find(c => ['BKN', 'OVC', 'VV'].includes(c.type) && c.altitude != null);
                r.ceil = lay ? lay.altitude * 100 : 9999;
            } else if ((strictFrom && r.vis != null) || /(^|\s)(CAVOK|NSC|SKC|CLR|NCD)(\s|$)/.test(String(p.raw || p.sanitized || '').split(/\sRMK\s/)[0])) {
                r.ceil = 9999;
            }
            return r;
        }
        // Missing elements inherit from the base state (explicit inheritance).
        function _tafMerge(base, ow) {
            return { wind: ow.wind || base.wind, vis: ow.vis != null ? ow.vis : base.vis, ceil: ow.ceil != null ? ow.ceil : base.ceil };
        }

        /**
         * Build an hourly Go/No-Go timeline from AVWX TAF forecast periods.
         * tafData: array of periods {type, start_time.dt, end_time.dt, wind_direction.value,
         *   wind_speed.value, wind_gust.value, visibility.value, clouds[{type, altitude}]}.
         * opts: {from: Date, hours: number (cap 30), rwyIdent, visUnits ('sm'|'m'|'km'), windUnits ('kt'|'m/s'|…)}
         * Returns [{start, end, status: GO|MARGINAL|NOGO|NODATA, reasons[], temp[]}]
         */
        function buildGoNoGoTimeline(tafData, mins, opts) {
            const o = opts || {};
            const periods = (Array.isArray(tafData) ? tafData : []).filter(p => p && p.start_time && p.end_time && p.start_time.dt && p.end_time.dt)
                .map(p => ({ p, s: new Date(p.start_time.dt).getTime(), e: new Date(p.end_time.dt).getTime(), t: String(p.type || 'FROM').toUpperCase() }))
                .filter(x => isFinite(x.s) && isFinite(x.e))
                .sort((a, b) => a.s - b.s);
            if (!periods.length || !mins) return [];
            const HOUR = 3600000;
            const validStart = Math.min(...periods.map(x => x.s));
            const validEnd = Math.max(...periods.map(x => x.e));
            const isTemp = t => /^(TEMPO|INTER|PROB)/.test(t);
            const unit = o.visUnits, windUnit = o.windUnits;

            // Field extraction / inheritance are shared with tafStateAt (map slider).
            const own = (p, strictFrom) => _tafOwn(p, strictFrom, unit, windUnit);
            const merge = _tafMerge;
            const toCond = st => {
                const w = st.wind || { dir: null, spd: 0, gust: 0 };
                const dirTrue = typeof w.dir === 'number' ? w.dir : (w.spd > 0 ? 'VRB' : null);
                return { ceilFt: st.ceil != null ? st.ceil : 9999, visSM: st.vis != null ? st.vis : 10, steady: w.spd, gust: w.gust, dirTrue };
            };
            const evalState = st => evaluateAgainstMins(toCond(st), mins, o.rwyIdent, { vrbConservative: true }).violations;

            // Resolve the chain of base states (initial/FROM/BECMG). BECMG counts from its start (conservative).
            const empty = { wind: null, vis: null, ceil: null };
            const bases = [];
            let cur = empty;
            periods.forEach(x => {
                if (isTemp(x.t)) return;
                cur = merge(cur, own(x.p, x.t === 'FROM' || x.t === ''));
                bases.push({ s: x.s, e: x.e, st: cur });
            });
            const temps = periods.filter(x => isTemp(x.t));

            let from = o.from instanceof Date ? o.from.getTime() : Math.floor(validStart / HOUR) * HOUR;
            from = Math.floor(from / HOUR) * HOUR;
            let hours = o.hours != null ? o.hours : Math.ceil((validEnd - from) / HOUR);
            hours = Math.max(0, Math.min(30, hours));

            const slots = [];
            for (let i = 0; i < hours; i++) {
                const s = from + i * HOUR, e = s + HOUR;
                const slot = { start: new Date(s), end: new Date(e), status: 'NODATA', reasons: [], temp: [] };
                if (e <= validStart || s >= validEnd) { slots.push(slot); continue; }
                // Base states in effect at any point in the hour: the latest one at slot start plus any starting within it.
                let atStart = null;
                bases.forEach(b => { if (b.s <= s) atStart = b; });
                const active = [];
                if (atStart) active.push(atStart);
                bases.forEach(b => { if (b.s > s && b.s < e) active.push(b); });
                if (!active.length && bases.length) active.push(bases[0]);
                active.forEach(b => {
                    evalState(b.st).forEach(v => { if (!slot.reasons.includes(v)) slot.reasons.push(v); });
                    temps.forEach(t => {
                        if (t.s < e && t.e > s) {
                            const label = (t.t || 'TEMPO');
                            evalState(merge(b.st, own(t.p, false))).forEach(v => {
                                const msg = `${label}: ${v}`;
                                if (!slot.reasons.includes(v) && !slot.temp.includes(msg)) slot.temp.push(msg);
                            });
                        }
                    });
                });
                slot.status = slot.reasons.length ? 'NOGO' : (slot.temp.length ? 'MARGINAL' : 'GO');
                slots.push(slot);
            }
            return slots;
        }

        /** Format visibility value (in SM) according to user's unit preference */
        function formatVisDisplay(smValue, visObj) {   // visObj (optional): the METAR visibility {value, repr} so a plain 10 SM is not shown as P6SM
            if (smValue == null) return '--';
            const unit = getVisUnit();
            if (unit === 'km') {
                const km = smValue * 1.60934;
                if (km >= 16) return '10 km or more';
                return `${km.toFixed(1)} km`;
            }
            // Statute miles
            if (smValue >= 10) return visObj && visObj.repr != null && !/^P/i.test(String(visObj.repr).trim()) && visObj.value >= 10 ? '10 SM' : 'P6SM';
            // Quarter-mile steps for clean display (1.75 → 1.75 SM). Below 5 SM round DOWN, so a shown value never lands
            // on the better side of a category boundary (4800 m = 2.98 SM must not read "3 SM", 1500 m = 0.93 SM not "1 SM").
            const rounded = smValue < 5 ? Math.floor(smValue * 4 + 1e-9) / 4 : Math.round(smValue * 4) / 4;
            return `${rounded} SM`;
        }
        
        /** METAR visibility in statute miles as the report gives it: the repr when it is P6SM ('6+'), else 'value SM' (10 is 10 SM, 6 is 6 SM) */
        function fmtVisSMRepr(vis) {
            if (!vis || vis.value == null) return '--';
            const r = String(vis.repr == null ? '' : vis.repr).trim().toUpperCase();
            if (/^P\d/.test(r)) return r.replace(/SM$/, '') + 'SM';
            return `${vis.value}SM`;
        }

        /** Format Celsius temperature according to user's unit preference */
        function formatTempDisplay(celsius) {
            if (celsius == null) return '--';
            if (getTempUnit() === 'f') return `${Math.round(celsius * 1.8 + 32)}°F`;
            return `${celsius}°C`;
        }
        
        /** Decode cloud array to human-readable string (most significant layer) */
        function decodeCloudLayer(clouds) {
            if (!clouds || clouds.length === 0) return 'clear';
            const typeMap = {
                SKC: 'sky clear',    CLR: 'clear',            FEW: 'few clouds',
                SCT: 'scattered clouds', BKN: 'broken clouds', OVC: 'overcast',
                VV:  'vertical visibility'
            };
            // Prefer ceiling layer (BKN/OVC/VV), fallback to topmost
            const hasH = c => c.altitude != null && isFinite(c.altitude);       // BKN/// : height not reported (not 0 ft)
            const ceiling = clouds.find(c => ['BKN','OVC','VV'].includes(c.type) && hasH(c));
            const layer   = ceiling || clouds.find(c => ['BKN','OVC','VV'].includes(c.type)) || clouds[clouds.length - 1];
            if (!hasH(layer)) return `${typeMap[layer.type] || layer.type}, height unknown`;
            const altFt   = (layer.altitude * 100).toLocaleString();
            return `${typeMap[layer.type] || layer.type} at ${altFt} ft`;
        }
        
        /** Set visibility unit and refresh dashboard */
        function setVisUnit(unit) {
            syncPref('efb_vis_unit', unit);
            document.getElementById('unitVisSm')?.classList.toggle('active-unit', unit === 'sm');
            document.getElementById('unitVisKm')?.classList.toggle('active-unit', unit === 'km');
            refreshUnitDependentViews();
        }
        
        /** Set temperature unit and refresh dashboard */
        function setTempUnit(unit) {
            syncPref('efb_temp_unit', unit);
            document.getElementById('unitTempC')?.classList.toggle('active-unit', unit === 'c');
            document.getElementById('unitTempF')?.classList.toggle('active-unit', unit === 'f');
            refreshUnitDependentViews();
        }

        function getPressUnit() { return localStorage.getItem('efb_press_unit') || 'hpa'; }
        
        function formatPressDisplay(altimeterValue) {
            if (!altimeterValue) return '--';
            let hpa, inhg;
            if (altimeterValue < 200) {          // value is inHg
                inhg = altimeterValue;
                hpa  = Math.round(altimeterValue * 33.8639);
            } else {                             // value is hPa
                hpa  = altimeterValue;
                inhg = (altimeterValue * 0.02953).toFixed(2);
            }
            return getPressUnit() === 'inhg'
                ? `${parseFloat(inhg).toFixed(2)} inHg`
                : `${hpa} hPa`;
        }
        
        function setPressUnit(unit) {
            syncPref('efb_press_unit', unit);
            document.getElementById('unitPressHpa')?.classList.toggle('active-unit',  unit === 'hpa');
            document.getElementById('unitPressInhg')?.classList.toggle('active-unit', unit === 'inhg');
            refreshUnitDependentViews();
        }

        // ── Altitude (ft | m) and wind speed (kt | km/h | m/s) — display only; internals stay ft / kt ──
        function getAltUnit()  { return localStorage.getItem('efb_alt_unit')  || 'ft'; }
        function getWindUnit() { return localStorage.getItem('efb_wind_unit') || 'kt'; }

        /** Altitude in feet → "14,300 ft" / "4,360 m" (metres rounded to 10). opts.approx prefixes "~". */
        function formatAltDisplay(ft, opts) {
            if (ft == null || !isFinite(ft)) return '--';
            const pre = opts && opts.approx ? '~' : '';
            if (getAltUnit() === 'm') return `${pre}${(Math.round(ft * 0.3048 / 10) * 10).toLocaleString('en-US')} m`;
            return `${pre}${Math.round(ft).toLocaleString('en-US')} ft`;
        }
        /** Compact altitude in thousands for strip cells: "14.3k" in ft or m. */
        function altThousands(ft) {
            if (ft == null || !isFinite(ft)) return '';
            return ((getAltUnit() === 'm' ? ft * 0.3048 : ft) / 1000).toFixed(1) + 'k';
        }
        function altUnitLabel() { return getAltUnit() === 'm' ? 'm' : 'ft'; }
        function windUnitLabel() { const u = getWindUnit(); return u === 'kmh' ? 'km/h' : u === 'ms' ? 'm/s' : 'kt'; }
        /** Wind speed in knots → number in the chosen unit. */
        function windSpeedNum(kt) {
            if (kt == null || !isFinite(kt)) return null;
            const u = getWindUnit();
            return Math.round(u === 'kmh' ? kt * 1.852 : u === 'ms' ? kt * 0.514444 : kt);
        }
        function formatWindSpeed(kt) {
            const n = windSpeedNum(kt);
            return n == null ? '--' : `${n} ${windUnitLabel()}`;
        }
        /** Celsius → rounded number in chosen unit (display only). */
        function tempNum(c) { return c == null || !isFinite(c) ? null : Math.round(getTempUnit() === 'f' ? c * 1.8 + 32 : c); }
        function tempStr(c) { const n = tempNum(c); return n == null ? '--' : `${n}°${getTempUnit() === 'f' ? 'F' : 'C'}`; }
        /** Temperature DIFFERENCE (°C) → chosen unit, 1 dp trimmed. */
        function tempDeltaNum(dc) { return +(getTempUnit() === 'f' ? dc * 1.8 : dc).toFixed(1); }
        /** QNH hPa → "1013" / "29.91" (number only) and with unit. */
        function pressNum(hpa) { return hpa == null ? '' : (getPressUnit() === 'inhg' ? (hpa * 0.02953).toFixed(2) : String(Math.round(hpa))); }
        function pressStr(hpa) { return hpa == null ? '--' : pressNum(hpa) + (getPressUnit() === 'inhg' ? ' inHg' : ' hPa'); }

        function setAltUnit(unit) {
            syncPref('efb_alt_unit', unit);
            document.getElementById('unitAltFt')?.classList.toggle('active-unit', unit === 'ft');
            document.getElementById('unitAltM')?.classList.toggle('active-unit', unit === 'm');
            refreshUnitDependentViews();
        }
        function setWindUnit(unit) {
            syncPref('efb_wind_unit', unit);
            document.getElementById('unitWindKt')?.classList.toggle('active-unit', unit === 'kt');
            document.getElementById('unitWindKmh')?.classList.toggle('active-unit', unit === 'kmh');
            document.getElementById('unitWindMs')?.classList.toggle('active-unit', unit === 'ms');
            refreshUnitDependentViews();
        }

        /** Re-render everything that shows a unit-dependent value (dashboard + 24H trend + hour sheet). */
        function refreshUnitDependentViews() {
            try { if (multiAirports.length > 0) renderMultiDashboard(); } catch (e) { console.warn('[units] dashboard', e); }
            try {
                if (meteoDataCache) {
                    drawMeteogram(meteoDataCache, 'meteoCanvas');
                    drawMeteogram(meteoDataCache, 'meteoCanvas2');
                }
                renderTrendStrips();
                renderMetarAnswer();
                renderWindsAloftTable();
                renderWindsGrid();
                const m = document.getElementById('windsAloftModal');
                if (m && m.style.display === 'flex' && meteoDataCache) showWindsAloftModal(_windsAloftHour);
            } catch (e) { console.warn('[units] trend', e); }
        }

        /** "Units ⚙" button in the 24H trend header: jump to Settings → Weather & units → Unit Preferences. */
        function openUnitSettings() {
            openSettingsPage('weather', '#unitPrefsTitle');
        }
    
        /** Set dashboard card style and refresh */
        function setDashCardStyle(style) {
            syncPref('efb_dash_card_style', style);
            document.getElementById('cardStyleRaw')?.classList.toggle('active-unit',      style === 'raw');
            document.getElementById('cardStyleDetailed')?.classList.toggle('active-unit', style === 'detailed');
            renderMultiDashboard();
        }

        /** Set dashboard grouping mode and refresh */
        // Dashboard view: the layout ('list' or 'grid' = cards), or 'map' while the full-screen map window is open; the map closes
        // back to the layout. Until the user picks one, phones start with the list and larger screens with the cards. The choice
        // stays on this device, because the better default differs per screen (efb_dash_view from before 5.63.0 is no longer used).
        function dashLayout() {
            let v = null; try { v = localStorage.getItem('efb_dash_layout'); } catch (e) {}
            if (v === 'list' || v === 'cards') return v === 'list' ? 'list' : 'grid';
            return Math.min(screen.width || innerWidth, screen.height || innerHeight) < 600 ? 'list' : 'grid';
        }
        function getDashView() { return (typeof mapFsOpen === 'function' && mapFsOpen()) ? 'map' : dashLayout(); }
        function _dashViewPills(view) {
            [['dashViewList', 'list'], ['dashViewGrid', 'grid'], ['dashViewMap', 'map']].forEach(([id, v]) => { const b = document.getElementById(id); b?.classList.toggle('active-unit', view === v); b?.setAttribute('aria-pressed', String(view === v)); });
        }
        function setDashView(view) {
            if (view !== 'map' && view !== dashLayout()) {   // picked: remember it and draw the airports again
                try { localStorage.setItem('efb_dash_layout', view === 'list' ? 'list' : 'cards'); } catch (e) {}
                if (typeof renderMultiDashboard === 'function') renderMultiDashboard();
            }
            _dashViewPills(view);
            const gridEl = document.getElementById('multiGrid');
            const mapEl  = document.getElementById('multiMap');
            if (gridEl) gridEl.style.display = view === 'map' ? 'none' : '';
            if (mapEl)  mapEl.style.display  = view === 'map' ? 'block' : 'none';
            // Hide group/reorder controls in map view
            const reorderBtn = document.getElementById('btnReorderDashboard');
            if (reorderBtn) reorderBtn.style.visibility = view === 'map' ? 'hidden' : '';
            if (view === 'map' && typeof _dashArrange !== 'undefined' && _dashArrange && typeof toggleDashArrange === 'function') toggleDashArrange(false);
            document.querySelectorAll('.map-only-btn').forEach(b => { b.style.display = view === 'map' ? '' : 'none'; });
            if (view === 'map' && typeof mapFullscreen === 'function') mapFullscreen(true);
            if (typeof mapBarToggle === 'function') mapBarToggle(view === 'map');
            if (view === 'map' && typeof renderMultiMap === 'function') {
                renderMultiMap({ recenter: true });
                if (typeof spellTell === 'function') spellTell('map');
            }
        }

        function setDashGroupMode(mode) {
            syncPref('efb_dash_group_mode', mode);
            document.getElementById('dashGroupNone')?.classList.toggle('active-unit',      mode === 'none');
            document.getElementById('dashGroupCustom')?.classList.toggle('active-unit',    mode === 'custom');
            document.getElementById('dashGroupCountry')?.classList.toggle('active-unit',   mode === 'country');
            document.getElementById('dashGroupContinent')?.classList.toggle('active-unit', mode === 'continent');
            renderMultiDashboard();
        }

        // ── Custom dashboard groups (cloud-synced) ───────────────────────
        // Stored as { groups: [{id,name,icaos[]}] } under efb_dash_custom_groups.
        // Cloud-synced (Storage.set) so the same groups appear across devices.
        function getCustomGroups() {
            try {
                const raw = localStorage.getItem('efb_dash_custom_groups');
                const obj = raw ? JSON.parse(raw) : null;
                if (obj && Array.isArray(obj.groups)) return obj.groups;
                if (Array.isArray(obj)) return obj;
            } catch(e) {}
            return [];
        }
        async function _saveCustomGroups(groups) {
            const payload = { groups };
            localStorage.setItem('efb_dash_custom_groups', JSON.stringify(payload));
            try { await Storage.set('efb_dash_custom_groups', payload); } catch(e) {}
        }
        async function loadCustomGroupsFromCloud() {
            try {
                const cloud = await Storage.get('efb_dash_custom_groups');
                if (cloud && Array.isArray(cloud.groups)) {
                    localStorage.setItem('efb_dash_custom_groups', JSON.stringify(cloud));
                }
            } catch(e) {}
        }
        async function createCustomGroup(name) {
            const trimmed = (name || '').trim();
            if (!trimmed) return null;
            const groups = getCustomGroups();
            const id = 'g_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            groups.push({ id, name: trimmed, icaos: [] });
            await _saveCustomGroups(groups);
            return id;
        }
        async function renameCustomGroup(id, name) {
            const trimmed = (name || '').trim();
            if (!trimmed) return;
            const groups = getCustomGroups();
            const g = groups.find(g => g.id === id);
            if (!g) return;
            g.name = trimmed;
            await _saveCustomGroups(groups);
        }
        async function deleteCustomGroup(id) {
            const groups = getCustomGroups().filter(g => g.id !== id);
            await _saveCustomGroups(groups);
        }
        async function setAirportGroups(icao, groupIds) {
            const code = (icao || '').toUpperCase();
            if (!code) return;
            const wanted = new Set(groupIds || []);
            const groups = getCustomGroups();
            for (const g of groups) {
                const has = g.icaos.includes(code);
                if (wanted.has(g.id) && !has) g.icaos.push(code);
                else if (!wanted.has(g.id) && has) g.icaos = g.icaos.filter(c => c !== code);
            }
            await _saveCustomGroups(groups);
            if (typeof renderMultiDashboard === 'function') renderMultiDashboard();
        }
        function getGroupsForAirport(icao) {
            const code = (icao || '').toUpperCase();
            return getCustomGroups().filter(g => g.icaos.includes(code));
        }

        // ── Settings panel handlers for custom groups ────────────────────
        async function onCreateCustomGroup() {
            const input = document.getElementById('cgNewNameInput');
            if (!input) return;
            const name = input.value;
            if (!name || !name.trim()) return;
            await createCustomGroup(name);
            input.value = '';
            renderCustomGroupsSettings();
            if (typeof renderMultiDashboard === 'function') renderMultiDashboard();
        }
        async function onRenameCustomGroup(id) {
            const groups = getCustomGroups();
            const g = groups.find(g => g.id === id);
            if (!g) return;
            const name = prompt('Rename group:', g.name);
            if (name == null) return;
            const t = name.trim();
            if (!t) return;
            await renameCustomGroup(id, t);
            renderCustomGroupsSettings();
            if (typeof renderMultiDashboard === 'function') renderMultiDashboard();
        }
        async function onDeleteCustomGroup(id) {
            const groups = getCustomGroups();
            const g = groups.find(g => g.id === id);
            if (!g) return;
            if (!confirm(`Delete group "${g.name}"?\n\nAirports in this group will be unassigned. They stay on your dashboard.`)) return;
            await deleteCustomGroup(id);
            renderCustomGroupsSettings();
            if (typeof renderMultiDashboard === 'function') renderMultiDashboard();
        }
        function renderCustomGroupsSettings() {
            const list = document.getElementById('cgList');
            if (!list) return;
            const groups = getCustomGroups();
            if (groups.length === 0) {
                list.innerHTML = `<div style="color:var(--sub-text);font-size:12px;font-style:italic;text-align:center;padding:8px;">
                    No custom groups yet. Create one above.</div>`;
                return;
            }
            list.innerHTML = groups.map(g => `
                <div class="cg-item">
                    <div class="cg-item-main">
                        <div class="cg-item-name">${g.name}</div>
                        <div class="cg-item-count">${(g.icaos || []).length} airport${(g.icaos || []).length === 1 ? '' : 's'}</div>
                    </div>
                    <div class="cg-item-actions">
                        <button class="cg-edit" type="button" onclick="onRenameCustomGroup('${g.id}')" title="Rename">✎</button>
                        <button class="cg-del"  type="button" onclick="onDeleteCustomGroup('${g.id}')" title="Delete">🗑</button>
                    </div>
                </div>`).join('');
        }

        // ── Collapsed dashboard groups (per-device) ──────────────────────
        // Stored as JSON array of group codes, e.g. ["JP","XX","★"].
        // Sentinel "★" = Favourites pseudo-group.
        function getDashCollapsedGroups() {
            try {
                const raw = localStorage.getItem('efb_dash_group_collapsed');
                const arr = raw ? JSON.parse(raw) : [];
                return new Set(Array.isArray(arr) ? arr : []);
            } catch(e) { return new Set(); }
        }
        function _saveDashCollapsedGroups(set) {
            localStorage.setItem('efb_dash_group_collapsed', JSON.stringify([...set]));
        }
        function isDashGroupCollapsed(code) {
            return getDashCollapsedGroups().has(code);
        }
        function toggleDashGroupCollapsed(code) {
            const set = getDashCollapsedGroups();
            if (set.has(code)) set.delete(code); else set.add(code);
            _saveDashCollapsedGroups(set);
            renderMultiDashboard();
        }
        /** Collapse-all if any expanded, else expand-all. `allCodes` is the
         *  set of group codes currently rendered (so we don't collapse codes
         *  that aren't on screen). */
        function toggleAllDashGroupsCollapsed(allCodes) {
            const set    = getDashCollapsedGroups();
            const codes  = [...new Set(allCodes)];
            const allCol = codes.every(c => set.has(c));
            if (allCol) {
                // Expand all currently rendered
                codes.forEach(c => set.delete(c));
            } else {
                codes.forEach(c => set.add(c));
            }
            _saveDashCollapsedGroups(set);
            renderMultiDashboard();
        }

        // ── Favourites toggle for dashboard cards ────────────────────────
        function isFavorite(icao) {
            return getFavorites().includes(icao);
        }
        async function toggleFavorite(icao) {
            const code = (icao || '').toUpperCase();
            if (!code) return;
            let favs = getFavorites();
            const i  = favs.indexOf(code);
            if (i === -1) favs.push(code); else favs.splice(i, 1);
            // Write through localStorage first for instant UI, then sync to cloud
            localStorage.setItem('efb_favorites', JSON.stringify(favs));
            if (typeof renderMultiDashboard === 'function') renderMultiDashboard();
            try { await Storage.set('efb_favorites', favs); } catch(e) {}
            if (typeof renderFavoritesSettings === 'function') renderFavoritesSettings();
            if (typeof renderHistory === 'function') renderHistory();
            showToast(i === -1 ? `★ ${code} pinned` : `☆ ${code} unpinned`);
        }
        
        /** Apply saved unit preferences to the Settings UI toggles */
        function loadUnitPreferences() {
            const vis   = getVisUnit();
            const temp  = getTempUnit();
            const press = getPressUnit();
            const card  = getDashCardStyle();
            const alt   = getAltUnit();
            const wind  = getWindUnit();
            document.getElementById('unitAltFt')?.classList.toggle('active-unit',    alt   === 'ft');
            document.getElementById('unitAltM')?.classList.toggle('active-unit',     alt   === 'm');
            document.getElementById('unitWindKt')?.classList.toggle('active-unit',   wind  === 'kt');
            document.getElementById('unitWindKmh')?.classList.toggle('active-unit',  wind  === 'kmh');
            document.getElementById('unitWindMs')?.classList.toggle('active-unit',   wind  === 'ms');
            document.getElementById('unitVisSm')?.classList.toggle('active-unit',    vis   === 'sm');
            document.getElementById('unitVisKm')?.classList.toggle('active-unit',    vis   === 'km');
            document.getElementById('unitTempC')?.classList.toggle('active-unit',    temp  === 'c');
            document.getElementById('unitTempF')?.classList.toggle('active-unit',    temp  === 'f');
            document.getElementById('unitPressHpa')?.classList.toggle('active-unit', press === 'hpa');
            document.getElementById('unitPressInhg')?.classList.toggle('active-unit',press === 'inhg');
            document.getElementById('cardStyleRaw')?.classList.toggle('active-unit',      card === 'raw');
            document.getElementById('cardStyleDetailed')?.classList.toggle('active-unit', card === 'detailed');
            const group = getDashGroupMode();
            document.getElementById('dashGroupNone')?.classList.toggle('active-unit',      group === 'none');
            document.getElementById('dashGroupCustom')?.classList.toggle('active-unit',    group === 'custom');
            document.getElementById('dashGroupCountry')?.classList.toggle('active-unit',   group === 'country');
            document.getElementById('dashGroupContinent')?.classList.toggle('active-unit', group === 'continent');
            _dashViewPills(getDashView());
        }
    
        // ================================================================
        // 7. INITIALIZATION
        // ================================================================
        function toggleLegend(show) {
            const el = document.getElementById('legendModal');
            if (show) el.classList.add('active'); else el.classList.remove('active');
        }

        async function initApp() {
            const ready = await Storage.init();
            if (!ready) return;
            linkBackupToAccessCode();   // once a day: keeps this phone's backup findable by its access code

            const mode = localStorage.getItem('efb_storage_mode');
            if (mode === 'cloud' && navigator.onLine) {
                await flushSyncQueue();   // offline edits from this device win over what is in the cloud
                if (!sessionStorage.getItem('_efb_just_restored')) await cloudRestoreAll();
            }
            sessionStorage.removeItem('_efb_just_restored');
            if (fastOn()) { const mp = (await Storage.get('efb_mins_active_profile')) || 'solo'; if (window.__minsShown && mp !== window.__minsShown) await switchMinsProfile(mp, true); }   // another device chose a different minimums profile

            renderStorageModeUI();
            updateApiQuickStats();
            initWorldClock();
            await initTheme();
            renderFavoritesSettings();
            renderHistory();
            await checkMultiDashboardEnabled();
            await checkNoGoBannerEnabled();
            if (typeof checkRoseArcsEnabled === 'function') await checkRoseArcsEnabled();
            loadUnitPreferences();
            applyMetarFirst();
            if (typeof loadAeroSearchModeSetting === 'function') loadAeroSearchModeSetting();
            if (typeof fetchToolVisibility === 'function') fetchToolVisibility();


            const savedDefault = await Storage.get('efb_default_station');
            const inputField   = document.getElementById('defaultIcaoInput');
            const dashEnabled  = await Storage.get('efb_multi_dashboard_enabled', false);
    
            // ── Apply correct starting tab BEFORE loading data ──
            // This prevents any flash of the METAR tab when dashboard mode is on.
            // Land on 'dashboard' (multi-airport grid) so restored airports are visible immediately.
            if (dashEnabled) {
                setTab('dashboard');
            }
    
            if (savedDefault) {
                inputField.value = savedDefault;
                document.getElementById('icao').value = savedDefault;
                loadPreferredRunwaySettings(savedDefault);
                // Force refresh if data is older than 1 hour
                const lastLoad = parseInt(localStorage.getItem('efb_last_load_ts') || '0');
                const isStale = (Date.now() - lastLoad) > 3600000; // 1 hour
                if (isStale) {
                    console.log('[Init] Last data > 1 hour old — force refreshing');
                    loadData('start');
                } else {
                    loadData();
                }
                } else {
                    document.getElementById('icao').value = '';
                    // Show the full-tab overlay instead of inline welcome
                    if (!sessionStorage.getItem('welcome_dismissed')) {
                        setTimeout(showWelcomeOverlay, 350); // slight delay so tabs render first
                    }
                    showOnboarding();
                }
                

            setInterval(updateClock, 1000);
            setTimeout(() => { window._newsDue = true; checkWhatsNew(); renderHelpWhatsNew(); }, 500);

            // No background polling: the single reopen handler lives in app.js.
            initHelpAccordion();
            initVersionLabels();
        }

        // ================================================================
        // 8. BACKEND FETCH LAYER
        // ================================================================
        // fetch() with a hard timeout so a hung request can never leave the UI
        // spinning; a timeout rejects like a network error (→ stale-cache fallback).
        async function fetchWithTimeout(url, opts = {}, ms = 12000) {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), ms);
            try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
            finally { clearTimeout(timer); }
        }

        // ↻, and a start or a return after more than an hour, want new answers. The saved METAR and TAF stay until the new ones are there (5.71.0): they used
        // to be deleted first, so without a connection the last report was gone just when it was needed. Everything else is deleted, as before (an old ATIS must not come back).
        const _sfAnew = window.__anew = new Map();   // key of a saved answer → since when a newer one is wanted (index.html reads it, too)
        function askAnew(key) { if (/^cache_\/api\/weather\?type=(metar|taf)&/.test(key)) _sfAnew.set(key, Date.now()); else localStorage.removeItem(key); }

        // One network request per endpoint at a time: when the weather page and
        // the dashboard ask for the same thing at once, they share the answer.
        const _sfInflight = new Map();
        function secureFetch(endpoint) {
            if (_sfInflight.has(endpoint)) return _sfInflight.get(endpoint);
            const p = _secureFetchOnce(endpoint).finally(() => _sfInflight.delete(endpoint));
            _sfInflight.set(endpoint, p);
            return p;
        }

        async function _secureFetchOnce(endpoint) {
            const F = window.__fast;   // Features in testing "fastload": index.html
            if (F && F.run && /type=(metar|taf|station)&/.test(endpoint) && F.list.includes(endpoint.slice(-4))) await F.run;   // the dashboard request under way brings it along
            const cacheKey = `cache_${endpoint}`;
            const cached   = localStorage.getItem(cacheKey);
            const cachedObj = cached ? (() => { try { return JSON.parse(cached); } catch(e) { return null; } })() : null;

            // Fresh cache → return immediately. Station info (name, runways,
            // coordinates) practically never changes, so keep it 7 days.
            // METARs are issued hourly (SPECIs in between), TAFs every 6 h, so these
            // windows let the dashboard and weather page share one download.
            const freshMs = /type=station(&|$)/.test(endpoint) ? 7 * 86400000
                          : /type=taf(&|$)/.test(endpoint)     ? 30 * 60000
                          : /type=metar(&|$)/.test(endpoint)   ? 10 * 60000
                          : /type=(near|search)(&|$)/.test(endpoint) ? 86400000
                          : /span=7d(&|$)/.test(endpoint)       ? 6 * 3600000   // likely runway: 7 days of winds
                          : /^\/api\/atis\?/.test(endpoint)       ? 10 * 60000
                          : 300000;
            // Station data saved before v5.9.5 has no magnetic variation: fetch it once more.
            const stale = /type=station(&|$)/.test(endpoint) && cachedObj && cachedObj.data && typeof cachedObj.data === 'object' && !('magnetic_variation' in cachedObj.data);
            if (cachedObj && !stale && !(cachedObj.ts < _sfAnew.get(cacheKey)) && Date.now() - cachedObj.ts < freshMs) {
                return cachedObj.data;
            }

            // Build request headers — always send access code if stored
            const headers = {};
            const accessCode = localStorage.getItem('efb_access_code');
            if (accessCode) headers['x-access-code'] = accessCode;
            // For the admin console's "last seen": app version, and home-screen app vs browser
            headers['x-app-version'] = window.APP_VERSION || '';
            headers['x-app-mode'] = (window.navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches)) ? 'app' : 'browser';

            try {
                const early = F && F.take(endpoint), got = early && await early;   // asked for when the page opened
                const res = got || await fetchWithTimeout(endpoint, { headers, cache: 'no-store' }, 12000);

                // Access revoked — clear code and show gate. A 429 marked access:'invalid' is the same answer
                // (wrong code, but this network has sent too many wrong codes this hour), not the usage quota.
                let accessInvalid429 = false;
                if (res.status === 429) { try { accessInvalid429 = (await res.clone().json())?.access === 'invalid'; } catch (e) {} }
                if (res.status === 403 || accessInvalid429) {
                    forgetAccessCode();
                    showAccessGate('🔒 Access revoked. Enter a new access code.');
                    throw new Error('Access revoked');
                }

                // 429 = hourly budget used up. Retrying only burns more of it, so
                // serve the last saved data if we have it and tell the user.
                if (res.status === 429) {
                    console.warn(`[Rate-limit] ${endpoint} → 429`);
                    if (typeof showToast === 'function' && !window.__sf429Toast) {
                        window.__sf429Toast = true;
                        showToast('⏳ Hourly data limit reached — showing saved data');
                        setTimeout(() => { window.__sf429Toast = false; }, 60000);
                    }
                    if (cachedObj) {
                        showOfflineBanner(cachedObj.ts);
                        return cachedObj.data;
                    }
                }

                if (!res.ok) {
                    // No connection, and the service worker has no copy (after an app update, or when the report came in a bundle): it answers 503 itself.
                    // That is no fault of the server, so the copy saved here counts (5.71.0). It used to say "METAR unavailable".
                    const none = res.status === 503 && ((await res.json().catch(() => null)) || {})._offline === true;
                    throw new Error(none ? 'Network unavailable' : `API Error: ${res.status}`);
                }
                const data = await res.json();

                // Service worker may return status 200 with stale offline data when
                // its own fetch timeout fires — detect via the _stale/_offline flags
                // it injects and treat it the same as a genuine network failure.
                if (data._stale || data._offline) {
                    console.warn(`[SW] Stale offline cache served for ${endpoint}`);
                    if (cachedObj) {
                        showOfflineBanner(cachedObj.ts);
                        if (typeof showSourceFooters === 'function') showSourceFooters();
                        return cachedObj.data;
                    }
                    throw new Error('Network unavailable');
                }

                localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
                hideOfflineBanner();
                return data;
            } catch (err) {
                if (err.message === 'Access revoked') throw err;
                // Server-side errors (4xx/5xx) mean the provider is reachable but
                // returning an error — propagate so loadData can show the
                // provider-down card. Only serve stale cache for genuine network
                // failures (device offline / can't reach the server at all).
                const isServerError = /^API Error: [45]\d\d$/.test(err.message || '');
                if (/^API Error: 40[04]$/.test(err.message || '') && _sfAnew.has(cacheKey)) localStorage.removeItem(cacheKey);   // there is none any more
                if (!isServerError && cachedObj) {
                    const ageMin = Math.round((Date.now() - cachedObj.ts) / 60000);
                    console.warn(`[Offline] Serving stale cache for ${endpoint} (${ageMin}m old)`);
                    showOfflineBanner(cachedObj.ts);
                    if (typeof showSourceFooters === 'function') showSourceFooters();
                    return cachedObj.data;
                }
                throw err;
            }
        }

        // ================================================================
        // 8b. ACCESS GATE
        // ================================================================
        // ── Admin announcement (set in the admin console; arrives with get_config) ──
        // Shown once per announcement: ✕ remembers its id on this phone.
        function showAnnouncement(a) {
            document.getElementById('annBanner')?.remove();
            if (!a || !a.text || !a.id) return;
            let seen = null; try { seen = localStorage.getItem('efb_announce_dismissed'); } catch (e) {}
            if (seen === String(a.id)) return;
            const el = document.createElement('div');
            el.id = 'annBanner'; el.className = 'ann-banner' + (a.level === 'warn' ? ' ann-warn' : ''); el.setAttribute('role', 'status');
            const ic = document.createElement('span'); ic.className = 'ann-ic'; ic.textContent = a.level === 'warn' ? '⚠️' : '📣';
            const tx = document.createElement('span'); tx.className = 'ann-tx'; tx.textContent = String(a.text);
            const x = document.createElement('button'); x.type = 'button'; x.className = 'ann-x'; x.setAttribute('aria-label', 'Dismiss'); x.textContent = '✕';
            x.onclick = () => { try { localStorage.setItem('efb_announce_dismissed', String(a.id)); } catch (e) {} el.remove(); };
            el.append(ic, tx, x);
            document.body.appendChild(el);
        }

        // ── Wishing pond (5.56.0) ─────────────────────────────────────────
        // A question round the admin starts (admin console → Wishing pond). get_config sends it only while this user has
        // not answered or skipped it; it opens once, when no other pop-up is on screen. Send → the note folds into a
        // paper plane and flies off; Skip → a coin drops into the pond. efb_wish_done keeps it from coming back here.
        const WISH_DONE_KEY = 'efb_wish_done';
        const WISH_MOODS = [['😣', 'Bad'], ['😕', 'Not great'], ['😐', 'OK'], ['🙂', 'Good'], ['😍', 'Love it']];
        let _wishTimer = null;
        function _wishDone(id) { try { localStorage.setItem(WISH_DONE_KEY, String(id)); } catch (e) {} }
        function _wishReady() {
            const vis = id => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none'; };
            const setup = [...document.querySelectorAll('.setup-overlay')].some(e => getComputedStyle(e).display !== 'none');
            return !_newsTimer && !vis('launchScreen') && !vis('accessGate') && !setup &&   // the welcome hint (no airports yet) is not a pop-up: the pond sits above it
                !document.querySelector('.modal-overlay.active, .whatsnew-overlay.active, .whatsnew-overlay.show, .rp-ov, #wishPond');
        }
        function showWishPond(w) {
            clearTimeout(_wishTimer);
            if (!w || !w.id || document.getElementById('wishPond')) return;
            let done = null; try { done = localStorage.getItem(WISH_DONE_KEY); } catch (e) {}
            if (done === String(w.id)) return;
            let tries = 0;
            const go = () => {
                if (!_wishReady()) { if (++tries < 300) _wishTimer = setTimeout(go, 1000); return; }   // waits up to 5 min (What's New, set-up…)
                _wishOpen(w);
            };
            _wishTimer = setTimeout(go, 1500);
        }
        function _wishEl(tag, cls, text) { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = String(text); return el; }
        function _wishOpen(w) {
            const ov = _wishEl('div', 'wp-ov'); ov.id = 'wishPond';
            ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'wpTitle');
            const card = _wishEl('div', 'wp-card');
            const pond = _wishEl('div', 'wp-pond'); pond.setAttribute('aria-hidden', 'true');
            pond.innerHTML = '<i class="wp-ring"></i><i class="wp-ring"></i><span class="wp-coin">🪙</span>';
            const title = _wishEl('div', 'wp-title', 'Wishing pond'); title.id = 'wpTitle';
            const note = _wishEl('div', 'wp-note', w.note || 'What would make METAR GO better for you?');
            const q1 = _wishEl('div', 'wp-q', 'How is METAR GO working for you?');
            const moods = _wishEl('div', 'wp-moods'); moods.setAttribute('role', 'group'); moods.setAttribute('aria-label', 'How is it working for you');
            let mood = null;
            WISH_MOODS.forEach(([face, label], i) => {
                const b = _wishEl('button', 'wp-mood', face); b.type = 'button'; b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', 'false'); b.title = label;
                b.onclick = () => { mood = mood === i + 1 ? null : i + 1; moods.querySelectorAll('.wp-mood').forEach((x, j) => { x.classList.toggle('on', mood === j + 1); x.setAttribute('aria-pressed', String(mood === j + 1)); }); };
                moods.appendChild(b);
            });
            const q2 = _wishEl('label', 'wp-q', '✨ Make a wish — what would you like it to do?'); q2.htmlFor = 'wpWish';
            const wish = _wishEl('textarea', 'wp-in'); wish.id = 'wpWish'; wish.maxLength = 1000; wish.rows = 3; wish.placeholder = 'I wish METAR GO could…';
            const q3 = _wishEl('label', 'wp-q', 'Anything that bugs you? (optional)'); q3.htmlFor = 'wpBug';
            const bug = _wishEl('textarea', 'wp-in'); bug.id = 'wpBug'; bug.maxLength = 500; bug.rows = 2; bug.placeholder = 'Something slow, confusing or missing…';
            const anonL = _wishEl('label', 'wp-anon'); const anon = document.createElement('input'); anon.type = 'checkbox'; anon.id = 'wpAnon';
            anonL.append(anon, document.createTextNode(' Send without my name'));
            const msg = _wishEl('div', 'wp-msg'); msg.setAttribute('role', 'status');
            const btns = _wishEl('div', 'wp-btns');
            const skip = _wishEl('button', 'wp-skip', 'Skip'); skip.type = 'button';
            const send = _wishEl('button', 'wp-send', 'Send my wish ✈️'); send.type = 'button';
            btns.append(skip, send);
            const small = _wishEl('div', 'wp-small', 'You will only see this once.');
            card.append(pond, title, note, q1, moods, q2, wish, q3, bug, anonL, msg, btns, small);
            ov.appendChild(card);
            document.body.appendChild(ov);
            requestAnimationFrame(() => ov.classList.add('in'));

            const post = body => fetch('/api/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App-Version': String(window.APP_VERSION || '') },
                body: JSON.stringify({ action: 'wish_answer', code: getStoredAccessCode() || undefined, id: w.id, ...body }) });
            skip.onclick = () => {
                skip.disabled = send.disabled = true;
                _wishDone(w.id);
                post({ skip: true }).catch(() => {});   // the animation does not wait for the network
                _wishSkipFx(ov, card);
            };
            send.onclick = async () => {
                const text = wish.value.trim(), b = bug.value.trim();
                if (!text && !b && !mood) { msg.textContent = 'Write a wish or pick a face — or tap Skip.'; wish.focus(); return; }
                skip.disabled = send.disabled = true; send.textContent = 'Sending…'; msg.textContent = '';
                let st = 0;
                try { st = (await post({ mood, wish: text, bug: b, anon: anon.checked })).status; } catch (e) { st = 0; }
                if (st === 200 || st === 409) { _wishDone(w.id); _wishSendFx(ov, card); return; }
                if (st === 410) { _wishDone(w.id); _wishClose(ov); if (typeof showToast === 'function') showToast('This wishing pond has closed — thank you anyway!', 4000); return; }
                skip.disabled = send.disabled = false; send.textContent = 'Send my wish ✈️';
                msg.textContent = st === 0 ? 'No connection — your text is still here, try again.' : 'Could not send — try again in a moment.';
            };
        }
        function _wishClose(ov) {
            ov.classList.remove('in'); ov.classList.add('out');
            setTimeout(() => ov.remove(), 400);
        }
        const _wishCalm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
        const _wishAnim = (el, frames, opts) => (el.animate ? el.animate(frames, { fill: 'forwards', ...opts }).finished.catch(() => {}) : Promise.resolve());
        function _wishThanks(ov, text) {
            const t = _wishEl('div', 'wp-thanks', text); t.setAttribute('role', 'status');
            ov.appendChild(t);
            return _wishAnim(t, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.9)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }], { duration: 300, easing: 'ease-out' });
        }
        // Send: the card shrinks into a sheet of paper, folds in half, turns into a paper plane and flies off to the top right.
        async function _wishSendFx(ov, card) {
            const safety = setTimeout(() => ov.remove(), 6000);
            if (_wishCalm() || !card.animate) {
                card.style.visibility = 'hidden'; _wishThanks(ov, 'Wish sent ✨ Thank you!');
                setTimeout(() => { _wishClose(ov); clearTimeout(safety); }, 1400); return;
            }
            const fx = _wishEl('div', 'wp-fx'); fx.setAttribute('aria-hidden', 'true');
            fx.innerHTML = '<div class="wp-paper"><i class="wp-half l"></i><i class="wp-half r"></i></div>' +
                '<svg class="wp-plane" viewBox="0 0 64 48" width="92" height="69"><path d="M2 22 L62 2 L40 46 L30 30 Z" fill="#fdfaf2" stroke="#8aa2bd" stroke-width="1.3" stroke-linejoin="round"/><path d="M62 2 L30 30 L27 43 L36 33.5" fill="#e4ddcc" stroke="#8aa2bd" stroke-width="1.3" stroke-linejoin="round"/></svg>';
            ov.appendChild(fx);
            const paper = fx.querySelector('.wp-paper'), plane = fx.querySelector('.wp-plane');
            const [l, r] = fx.querySelectorAll('.wp-half');
            await Promise.all([
                _wishAnim(card, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.35)' }], { duration: 320, easing: 'cubic-bezier(.4,0,.6,1)' }),
                _wishAnim(paper, [{ opacity: 0, transform: 'scale(1.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(.4,0,.6,1)' })
            ]);
            await Promise.all([   // fold in half (both sides toward the middle)
                _wishAnim(l, [{ transform: 'rotateY(0)' }, { transform: 'rotateY(78deg)' }], { duration: 260, easing: 'ease-in' }),
                _wishAnim(r, [{ transform: 'rotateY(0)' }, { transform: 'rotateY(-78deg)' }], { duration: 260, easing: 'ease-in' })
            ]);
            _wishAnim(paper, [{ opacity: 1 }, { opacity: 0 }], { duration: 120 });
            await _wishAnim(plane, [{ opacity: 0, transform: 'scale(.5) rotate(25deg)' }, { opacity: 1, transform: 'scale(1.08) rotate(-4deg)' }, { opacity: 1, transform: 'scale(1) rotate(0)' }], { duration: 260, easing: 'ease-out' });
            const W = innerWidth, H = innerHeight;
            _wishAnim(ov, [{ backgroundColor: 'rgba(6,18,36,.72)' }, { backgroundColor: 'rgba(6,18,36,.35)' }], { duration: 1100 });
            await _wishAnim(plane, [
                { transform: 'translate(0,0) rotate(0) scale(1)', opacity: 1 },
                { transform: 'translate(-22px,14px) rotate(8deg) scale(1)', opacity: 1, offset: .15 },                     // wind-up
                { transform: `translate(${W * .28}px,${-H * .12}px) rotate(-14deg) scale(.85)`, opacity: 1, offset: .55 },
                { transform: `translate(${W * .75}px,${-H * .6}px) rotate(-28deg) scale(.4)`, opacity: 0 }
            ], { duration: 1150, easing: 'cubic-bezier(.45,0,.55,1)' });
            await _wishThanks(ov, 'Wish sent ✨ Thank you!');
            setTimeout(() => { _wishClose(ov); clearTimeout(safety); }, 1100);
        }
        // Skip: the card sinks away, a coin drops into the pond and the water ripples.
        async function _wishSkipFx(ov, card) {
            const safety = setTimeout(() => ov.remove(), 6000);
            if (_wishCalm() || !card.animate) {
                card.style.visibility = 'hidden'; _wishThanks(ov, 'Maybe next time 🌊');
                setTimeout(() => { _wishClose(ov); clearTimeout(safety); }, 1200); return;
            }
            const fx = _wishEl('div', 'wp-sink'); fx.setAttribute('aria-hidden', 'true');
            fx.innerHTML = '<div class="wp-water"><i></i><i></i><i></i></div><span class="wp-drop">🪙</span>';
            ov.appendChild(fx);
            const water = fx.querySelector('.wp-water'), coin = fx.querySelector('.wp-drop'), rings = fx.querySelectorAll('.wp-water i');
            await Promise.all([
                _wishAnim(card, [{ opacity: 1, transform: 'translateY(0) scale(1)' }, { opacity: 0, transform: 'translateY(60px) scale(.9)' }], { duration: 360, easing: 'ease-in' }),
                _wishAnim(water, [{ opacity: 0, transform: 'translate(-50%,0) scale(.6)' }, { opacity: 1, transform: 'translate(-50%,0) scale(1)' }], { duration: 360, easing: 'ease-out' })
            ]);
            await _wishAnim(coin, [
                { transform: 'translate(-50%,-140px) rotateY(0)', opacity: 0 },
                { transform: 'translate(-50%,-140px) rotateY(0)', opacity: 1, offset: .15 },
                { transform: 'translate(-50%,0) rotateY(720deg)', opacity: 1, offset: .9 },
                { transform: 'translate(-50%,12px) rotateY(720deg) scale(.6)', opacity: 0 }
            ], { duration: 620, easing: 'cubic-bezier(.5,0,.9,.6)' });
            rings.forEach((ring, i) => _wishAnim(ring, [{ transform: 'scale(.15)', opacity: .9 }, { transform: 'scale(1.5)', opacity: 0 }], { duration: 1000, delay: i * 180, easing: 'ease-out' }));
            await _wishThanks(ov, 'Maybe next time 🌊');
            setTimeout(() => { _wishClose(ov); clearTimeout(safety); }, 1100);
        }

        function getStoredAccessCode() {
            return localStorage.getItem('efb_access_code') || null;
        }

        // ================================================================
        // REPORT A PROBLEM — users → admin console (api/access report_*)
        // ================================================================
        // Last few JavaScript errors on this phone, attached to reports (shown to the user first).
        window._efbErrors = window._efbErrors || [];
        function _rpNoteError(m) {
            m = String(m || '').slice(0, 200);
            if (!m) return;
            window._efbErrors.push(m);
            if (window._efbErrors.length > 5) window._efbErrors.shift();
        }
        window.addEventListener('error', e => _rpNoteError(e && (e.message || (e.error && e.error.message))));
        window.addEventListener('unhandledrejection', e => _rpNoteError('Promise: ' + (e && e.reason && (e.reason.message || e.reason))));

        const RP_CATS = [['data', 'Wrong weather data'], ['broken', 'Something broken'], ['idea', 'Idea']];
        const RP_STATUS = { new: 'Sent', seen: 'Seen', planned: 'Planned', fixed: 'Fixed', wontfix: "Won't fix" };

        function _rpEl(tag, cls, text) {
            const el = document.createElement(tag);
            if (cls) el.className = cls;
            if (text != null) el.textContent = String(text);
            return el;
        }
        function _rpScreen() {
            const tab = document.querySelector('.view-section.active');
            const name = tab && tab.id ? tab.id.replace(/^tab-/, '') : '';
            const tool = document.querySelector('.modal.active .modal-title, .modal.active h2, .modal.active h3');
            return (name ? name.charAt(0).toUpperCase() + name.slice(1) : 'App') + (tool && tool.textContent.trim() ? ' · ' + tool.textContent.trim().slice(0, 30) : '');
        }
        // What gets attached: the airport and the exact text on screen for it, app version, device, screen, recent errors.
        // icao '' + noFallback → no airport attached ("None" in the picker); icao '' alone → the airport loaded on the Weather tab.
        function _rpContext(icao, noFallback) {
            const ctx = { screen: _rpScreen(), ver: window.APP_VERSION || '', errors: (window._efbErrors || []).slice(-5), raw: {} };
            const mode = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone ? 'app' : 'browser';
            ctx.mode = mode;
            let code = icao ? String(icao).toUpperCase() : '';
            try {
                if (code) {
                    const c = (typeof multiDataCache !== 'undefined' && multiDataCache[code]) || null;
                    if (c && c.metar && c.metar.raw) ctx.raw.metar = c.metar.raw;
                    const card = document.querySelector(`.multi-card[data-icao="${code}"] .dash-taf-raw`);
                    if (card && card.textContent.trim()) ctx.raw.taf = card.textContent.trim();
                }
                const curIcao = lastMetarObj && (lastMetarObj.station || (lastMetarObj.raw || '').split(' ')[0]);
                if (!code && curIcao && !noFallback) code = String(curIcao).toUpperCase();
                if (code && curIcao && String(curIcao).toUpperCase() === code) {
                    if (!ctx.raw.metar && lastMetarObj.raw) ctx.raw.metar = lastMetarObj.raw;
                    if (!ctx.raw.taf && tafDataCache && tafDataCache.raw) ctx.raw.taf = tafDataCache.raw;
                }
            } catch (e) {}
            if (code) ctx.icao = code;
            if (!ctx.raw.metar && !ctx.raw.taf) delete ctx.raw;
            return ctx;
        }
        function _rpDeviceLabel() {
            const ua = navigator.userAgent || '';
            const ios = ua.match(/OS (\d+)[_.](\d+)/);
            if (/iPhone/.test(ua)) return 'iPhone' + (ios ? ` · iOS ${ios[1]}.${ios[2]}` : '');
            if (/iPad/.test(ua)) return 'iPad' + (ios ? ` · iPadOS ${ios[1]}.${ios[2]}` : '');
            const a = ua.match(/Android (\d+)/); if (a) return 'Android ' + a[1];
            if (/Macintosh/.test(ua)) return 'Mac';
            if (/Windows/.test(ua)) return 'Windows';
            return 'Other device';
        }
        async function _rpApi(body) {
            const code = getStoredAccessCode();
            const res = await fetchWithTimeout('/api/access', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-app-version': window.APP_VERSION || '',
                           'x-app-mode': ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone) ? 'app' : 'browser' },
                body: JSON.stringify({ ...body, code })
            }, 15000);
            let data = {}; try { data = await res.json(); } catch (e) {}
            if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
            return data;
        }
        function _rpSheet(id) {
            document.getElementById(id)?.remove();
            const ov = _rpEl('div', 'rp-ov'); ov.id = id;
            const sh = _rpEl('div', 'rp-sheet'); sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true');
            sh.appendChild(_rpEl('div', 'rp-grab'));
            ov.appendChild(sh);
            ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
            document.body.appendChild(ov);
            return { ov, sh };
        }
        function _rpHead(sh, title, ov) {
            const h = _rpEl('div', 'rp-head');
            h.appendChild(_rpEl('div', 'rp-title', title));
            const x = _rpEl('button', 'rp-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = () => ov.remove();
            h.appendChild(x); sh.appendChild(h);
        }

        function openReport(icao) {
            if (!getStoredAccessCode()) { if (typeof showToast === 'function') showToast('Enter your access code first'); return; }
            let ctx = _rpContext(icao);
            const { ov, sh } = _rpSheet('reportSheet');
            _rpHead(sh, 'Report a problem', ov);

            // Airport picker: the loaded airport + dashboard airports + None. Its METAR/TAF on screen is attached.
            const dash = (typeof multiAirports !== 'undefined' && Array.isArray(multiAirports)) ? multiAirports : [];
            const airports = [...new Set([ctx.icao, ...dash].filter(Boolean).map(a => String(a).toUpperCase()))].slice(0, 30);
            let ta, renderBox;
            if (airports.length) {
                sh.appendChild(_rpEl('div', 'rp-lbl', 'Airport (optional)'));
                const ap = _rpEl('div', 'rp-chips rp-airports'); ap.id = 'reportAirports';
                [...airports, ''].forEach(a => {
                    const b = _rpEl('button', 'rp-chip' + ((ctx.icao || '') === a ? ' sel' : ''), a || 'None'); b.type = 'button'; b.dataset.icao = a;
                    b.onclick = () => {
                        ctx = _rpContext(a, true);
                        ap.querySelectorAll('.rp-chip').forEach(c => c.classList.toggle('sel', c === b));
                        if (ta) ta.placeholder = ctx.icao ? `What looks wrong at ${ctx.icao}?` : 'What happened, or what would help?';
                        if (renderBox) renderBox();
                    };
                    ap.appendChild(b);
                });
                sh.appendChild(ap);
                sh.appendChild(_rpEl('div', 'rp-note rp-note-left', 'Its METAR/TAF on screen will be attached.'));
                sh.appendChild(_rpEl('div', 'rp-lbl', 'Category'));
            }

            let cat = ctx.icao && ctx.raw ? 'data' : null;
            const chips = _rpEl('div', 'rp-chips');
            RP_CATS.forEach(([k, label]) => {
                const b = _rpEl('button', 'rp-chip' + (k === cat ? ' sel' : ''), label); b.type = 'button'; b.dataset.cat = k;
                b.onclick = () => { cat = k; chips.querySelectorAll('.rp-chip').forEach(c => c.classList.toggle('sel', c === b)); };
                chips.appendChild(b);
            });
            sh.appendChild(chips);
            sh.appendChild(_rpEl('div', 'rp-lbl', "What's wrong?"));
            ta = _rpEl('textarea', 'rp-ta'); ta.id = 'reportMsg'; ta.maxLength = 1000; ta.rows = 3;
            ta.placeholder = ctx.icao ? `What looks wrong at ${ctx.icao}?` : 'What happened, or what would help?';
            sh.appendChild(ta);

            // "Sent with your report" — exactly what is attached
            const box = _rpEl('div', 'rp-ctx');
            const bh = _rpEl('div', 'rp-ctx-h'); bh.appendChild(_rpEl('span', '', 'Sent with your report'));
            const tog = _rpEl('span', '', 'Show ▾'); bh.appendChild(tog); box.appendChild(bh);
            const bb = _rpEl('div', 'rp-ctx-b'); bb.hidden = true;
            renderBox = () => {
                bb.replaceChildren();
                const line = (label, val) => { const d = _rpEl('div'); d.appendChild(_rpEl('b', '', label + ' ')); d.appendChild(document.createTextNode(val)); bb.appendChild(d); };
                if (ctx.icao) line('Airport', ctx.icao + (ctx.raw ? ' · weather text shown' : ' · no weather text loaded'));
                if (ctx.raw && ctx.raw.metar) bb.appendChild(_rpEl('div', 'rp-mono', ctx.raw.metar));
                if (ctx.raw && ctx.raw.taf) bb.appendChild(_rpEl('div', 'rp-mono', ctx.raw.taf));
                line('App', `${ctx.ver} · ${_rpDeviceLabel()} · ${ctx.mode}`);
                line('Screen:', ctx.screen);
                line('Recent errors:', ctx.errors.length ? ctx.errors.join(' | ') : 'none');
            };
            renderBox();
            box.appendChild(bb);
            bh.onclick = () => { bb.hidden = !bb.hidden; tog.textContent = bb.hidden ? 'Show ▾' : 'Hide ▴'; };
            sh.appendChild(box);

            const msg = _rpEl('div', 'rp-err'); msg.id = 'reportErr'; sh.appendChild(msg);
            const send = _rpEl('button', 'rp-btn', 'Send report'); send.type = 'button'; send.id = 'reportSend';
            send.onclick = async () => {
                msg.textContent = '';
                if (!cat) { msg.textContent = 'Pick what kind of report this is.'; return; }
                if (!ta.value.trim()) { msg.textContent = 'Write a few words about it.'; ta.focus(); return; }
                send.disabled = true; send.textContent = 'Sending…';
                try {
                    await _rpApi({ action: 'report_submit', cat, msg: ta.value.trim(), ctx });
                    _rpSent(sh, ov);
                } catch (e) {
                    msg.textContent = (e && e.message) || 'Could not send. Check your connection and try again.';
                    send.disabled = false; send.textContent = 'Send report';
                }
            };
            sh.appendChild(send);
            const cancel = _rpEl('button', 'rp-cancel', 'Cancel'); cancel.type = 'button'; cancel.onclick = () => ov.remove();
            sh.appendChild(cancel);
            sh.appendChild(_rpEl('div', 'rp-note', 'Goes only to the app admin.'));
        }
        function _rpSent(sh, ov) {
            sh.replaceChildren(_rpEl('div', 'rp-grab'));
            const ok = _rpEl('div', 'rp-ok'); ok.id = 'reportSent';
            ok.appendChild(_rpEl('div', 'tick', '✓'));
            ok.appendChild(_rpEl('h2', '', 'Thanks — report sent'));
            ok.appendChild(_rpEl('p', '', "You'll see a reply under ⚙ Settings & Help → About → My reports."));
            sh.appendChild(ok);
            const done = _rpEl('button', 'rp-btn', 'Done'); done.type = 'button'; done.onclick = () => ov.remove();
            sh.appendChild(done);
        }

        // Unread replies badge (count arrives with get_config). A toast once when a new reply arrives.
        // ── Admin settings preset (5.23.0) ─────────────────────────────────
        // The admin console can set a user's visual settings (theme, startup aircraft, runway
        // scene, live weather, dashboard grouping). It arrives with get_config as {v, settings};
        // applied once per version (efb_preset_applied, synced so a second device does not re-apply it), through the
        // normal setters so the values sync like the user's own. The user can change them after.
        const PRESET_KEYS = ['efb_theme', 'efb_launch_mode', 'efb_launch_aircraft', 'efb_launch_picks', 'efb_ac_favs', 'efb_ac_group',
            'efb_runway', 'efb_runway_ops', 'efb_runway_mode', 'efb_runway_picks', 'efb_runway_tower', 'efb_wx_fx', 'efb_dash_group_mode', 'efb_dash_card_style', 'efb_time_zone', 'efb_warn_popup',
            'efb_start_film', 'efb_start_film_first', 'efb_start_film_later', 'efb_start_film_wx'];   // startup film (5.67.0)
        function applyAdminPreset(preset) {
            if (!preset || !preset.v || !preset.settings || typeof preset.settings !== 'object') return false;
            if (localStorage.getItem('efb_preset_applied') === String(preset.v)) return false;
            const st = preset.settings, done = [];
            for (const k of PRESET_KEYS) {
                if (!(k in st)) continue;
                const v = st[k];
                const isList = Array.isArray(v);
                if (isList !== ['efb_launch_picks', 'efb_ac_favs', 'efb_runway_picks'].includes(k)) continue;
                if (!isList && typeof v !== 'string') continue;
                try {
                    if (k === 'efb_theme') { if (typeof setTheme === 'function') setTheme(v); }
                    else if (k === 'efb_dash_group_mode' && typeof setDashGroupMode === 'function') setDashGroupMode(v);
                    else if (k === 'efb_dash_card_style' && typeof setDashCardStyle === 'function') setDashCardStyle(v);
                    else syncPref(k, v);
                    done.push(k);
                } catch (e) { console.warn('[preset]', k, e); }
            }
            try { syncPref('efb_preset_applied', String(preset.v)); } catch (e) { try { localStorage.setItem('efb_preset_applied', String(preset.v)); } catch (e2) {} }
            const call = f => { try { if (typeof window[f] === 'function') window[f](); } catch (e) {} };
            ['runwayApply', 'wxApply', 'renderLaunchAircraftPicker', 'renderRunwayPicker', 'renderWxPicker', 'prepareNextLaunchAircraft'].forEach(call);
            if (done.includes('efb_time_zone')) call('tzRefresh');
            if (done.includes('efb_warn_popup')) call('renderWarnPopPicker');
            if (done.some(k => k.startsWith('efb_start_film'))) call('startFilmSync');   // shows the new choice in Settings; it plays from the next start
            if (typeof renderMultiDashboard === 'function' && (done.includes('efb_dash_group_mode') || done.includes('efb_dash_card_style'))) { try { renderMultiDashboard(); } catch (e) {} }
            if (done.length && typeof showToast === 'function') showToast('⚙️ Your admin set up your settings (theme, start screen, scene). You can still change them in ⚙ Settings & Help.', 6000);
            return done.length > 0;
        }

        function setReportReplies(n) {
            n = parseInt(n, 10) || 0;
            const b = document.getElementById('myReportsBadge');
            if (b) { b.textContent = n === 1 ? '1 reply' : `${n} replies`; b.hidden = n === 0; }
            if (typeof renderSettingsBadge === 'function') renderSettingsBadge();   // 5.44.0: mirror on the Settings list row
            let last = 0; try { last = parseInt(localStorage.getItem('efb_report_replies_seen'), 10) || 0; } catch (e) {}
            if (n > last && typeof showToast === 'function') showToast('💬 The admin replied to you', 9000, { label: 'Open', run: () => openMyReports() });
            try { localStorage.setItem('efb_report_replies_seen', String(n)); } catch (e) {}
        }

        // ── Wishes inbox (5.57.0) ─────────────────────────────────────────
        // Only for access codes the owner picked in the admin console (Wishing pond → Read wishes in the app).
        // get_config sends {round, count, live}; "new" = answers since this phone last opened the inbox. Read only:
        // replies are still written in the admin console.
        const WISH_INBOX_SEEN = 'efb_wish_inbox_seen';
        function _wishInboxSeen() { try { const v = JSON.parse(localStorage.getItem(WISH_INBOX_SEEN) || 'null'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
        function setWishInbox(info) {
            window._wishInbox = info && typeof info === 'object' ? info : null;
            const row = document.getElementById('wishInboxRow'), b = document.getElementById('wishInboxBadge');
            if (row) row.hidden = !window._wishInbox;
            const seen = _wishInboxSeen();
            const n = window._wishInbox && window._wishInbox.round ? Math.max(0, (window._wishInbox.count || 0) - (seen.round === window._wishInbox.round ? (seen.count || 0) : 0)) : 0;
            if (b) { b.textContent = `${n} new`; b.hidden = n === 0; }
            if (typeof renderSettingsBadge === 'function') renderSettingsBadge();
            if (n > 0 && (seen.toasted !== window._wishInbox.round + ':' + window._wishInbox.count) && typeof showToast === 'function') {
                showToast(`🪙 ${n} new ${n === 1 ? 'wish' : 'wishes'}`, 9000, { label: 'Open', run: () => openWishInbox() });
                try { localStorage.setItem(WISH_INBOX_SEEN, JSON.stringify({ ...seen, toasted: window._wishInbox.round + ':' + window._wishInbox.count })); } catch (e) {}
            }
        }
        async function openWishInbox() {
            if (!getStoredAccessCode()) { if (typeof showToast === 'function') showToast('Enter your access code first'); return; }
            const { ov, sh } = _rpSheet('wishInboxSheet');
            _rpHead(sh, 'Wishes inbox', ov);
            const list = _rpEl('div', 'rp-list'); list.id = 'wishInboxList';
            list.appendChild(_rpEl('div', 'rp-note', 'Loading…'));
            sh.appendChild(list);
            let d;
            try { d = await _rpApi({ action: 'wish_inbox' }); }
            catch (e) { list.replaceChildren(_rpEl('div', 'rp-err', (e && e.message) || 'Could not load the wishes.')); return; }
            list.replaceChildren();
            const answers = Array.isArray(d.answers) ? d.answers : [];
            if (!d.wish) { list.appendChild(_rpEl('div', 'rp-note', 'No wishing pond round yet. Start one in the admin console → Wishing pond.')); }
            else {
                const faces = ['', '😣', '😕', '😐', '🙂', '😍'];
                const tally = [1, 2, 3, 4, 5].map(m => { const n = answers.filter(a => a.mood === m).length; return n ? faces[m] + ' ' + n : ''; }).filter(Boolean).join('  ');
                const head = _rpEl('div', 'rp-note wi-sum', `${d.live ? 'Open' : 'Closed'} · ${answers.length} ${answers.length === 1 ? 'wish' : 'wishes'} · ${d.skips || 0} skipped` + (tally ? '\n' + tally : ''));
                list.appendChild(head);
                if (Array.isArray(d.people) && d.people.length) {
                    const grp = s => d.people.filter(p => p.status === s).map(p => p.name || p.code).join(', ') || '—';
                    list.appendChild(_rpEl('div', 'rp-note wi-sum', `Sent: ${grp('sent')}\nSkipped: ${grp('skip')}\nNot yet: ${grp('waiting')}`));
                }
                if (!answers.length) list.appendChild(_rpEl('div', 'rp-note', 'No wishes yet.'));
                const seen = _wishInboxSeen(), before = seen.round === d.wish.id ? (seen.count || 0) : 0;
                answers.forEach((a, i) => {
                    const fresh = i < answers.length - before;   // newest first
                    const card = _rpEl('div', 'rp-card' + (fresh ? ' unread' : ''));
                    const top = _rpEl('div', 'rp-top');
                    const ct = _rpEl('div', 'rp-cat');
                    if (fresh) ct.appendChild(_rpEl('span', 'rp-dot'));
                    const dt = a.at ? new Date(a.at) : null;
                    const when = dt && isFinite(dt) ? dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
                    ct.appendChild(document.createTextNode([(a.mood ? faces[a.mood] + ' ' : '') + (a.anon ? 'Anonymous' : (a.name || a.code || '?')), when].filter(Boolean).join(' · ')));
                    top.appendChild(ct);
                    if (a.reply) top.appendChild(_rpEl('span', 'rp-pill ' + (a.reply.status === 'fixed' ? 'fixed' : a.reply.status === 'planned' ? 'planned' : 'seen'), RP_STATUS[a.reply.status] || 'Seen'));
                    card.appendChild(top);
                    if (a.wish) card.appendChild(_rpEl('div', 'rp-msg', '✨ ' + a.wish));
                    if (a.bug) card.appendChild(_rpEl('div', 'rp-msg', '🐞 ' + a.bug));
                    if (a.reply && a.reply.text) { const rb = _rpEl('div', 'rp-reply'); rb.appendChild(_rpEl('small', '', 'Your reply')); rb.appendChild(document.createTextNode(a.reply.text)); card.appendChild(rb); }
                    list.appendChild(card);
                });
                try { localStorage.setItem(WISH_INBOX_SEEN, JSON.stringify({ round: d.wish.id, count: answers.length, toasted: d.wish.id + ':' + answers.length })); } catch (e) {}
                if (window._wishInbox) setWishInbox({ ...window._wishInbox, round: d.wish.id, count: answers.length });
            }
            const link = _rpEl('a', 'rp-note wi-link', 'Reply in the admin console ↗'); link.href = '/admin.html'; link.target = '_blank'; link.rel = 'noopener';
            sh.appendChild(link);
        }

        async function openMyReports() {
            if (!getStoredAccessCode()) { if (typeof showToast === 'function') showToast('Enter your access code first'); return; }
            const { ov, sh } = _rpSheet('myReportsSheet');
            _rpHead(sh, 'My reports', ov);
            const list = _rpEl('div', 'rp-list'); list.id = 'myReportsList';
            list.appendChild(_rpEl('div', 'rp-note', 'Loading…'));
            sh.appendChild(list);
            let reports = [];
            try { reports = (await _rpApi({ action: 'report_mine' })).reports || []; }
            catch (e) { list.replaceChildren(_rpEl('div', 'rp-err', (e && e.message) || 'Could not load your reports.')); return; }
            list.replaceChildren();
            if (!reports.length) list.appendChild(_rpEl('div', 'rp-note', "You haven't sent any reports yet."));
            const catName = Object.fromEntries(RP_CATS);
            reports.forEach(r => {
                const card = _rpEl('div', 'rp-card' + (r.unread ? ' unread' : ''));
                const top = _rpEl('div', 'rp-top');
                const left = _rpEl('div');
                const ct = _rpEl('div', 'rp-cat');
                if (r.unread) ct.appendChild(_rpEl('span', 'rp-dot'));
                const d = r.at ? new Date(r.at) : null;
                const when = d && isFinite(d) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
                ct.appendChild(document.createTextNode([catName[r.cat] || 'Report', r.icao, when].filter(Boolean).join(' · ')));
                left.appendChild(ct);
                top.appendChild(left);
                top.appendChild(_rpEl('span', 'rp-pill ' + (r.status === 'fixed' ? 'fixed' : r.status === 'new' ? 'new' : r.status === 'planned' ? 'planned' : 'seen'), RP_STATUS[r.status] || 'Sent'));
                card.appendChild(top);
                card.appendChild(_rpEl('div', 'rp-msg', r.msg));
                if (r.reply) {
                    const rb = _rpEl('div', 'rp-reply');
                    rb.appendChild(_rpEl('small', '', 'Reply from admin'));
                    rb.appendChild(document.createTextNode(r.reply));
                    card.appendChild(rb);
                }
                list.appendChild(card);
            });
            sh.appendChild(_rpEl('div', 'rp-note', 'Only you and the app admin can see your reports.'));
            if (reports.some(r => r.unread)) {
                try { await _rpApi({ action: 'report_read' }); setReportReplies(0); } catch (e) {}
            }
        }

        // Second copy of the access code in IndexedDB (like the Backup Code): iOS can clear localStorage on its own.
        async function _accessDb() { if (!EFB_DB.db) { try { await EFB_DB.init(); } catch (e) {} } }
        async function saveAccessCodeCopy(code) { try { await _accessDb(); await EFB_DB.set('_efb_access_code', code); } catch (e) {} }
        async function recoverAccessCode() {
            try {
                await _accessDb();
                const v = await EFB_DB.get('_efb_access_code');
                if (typeof v === 'string' && /^[A-Z0-9-]{4,20}$/.test(v)) { localStorage.setItem('efb_access_code', v); return v; }
            } catch (e) {}
            return null;
        }
        function forgetAccessCode() {
            localStorage.removeItem('efb_access_code');
            try { Promise.resolve(EFB_DB.delete('_efb_access_code')).catch(() => {}); } catch (e) {}
        }

        async function checkAccessGate() {
            const code = getStoredAccessCode() || await recoverAccessCode();

            // No code stored — show gate immediately
            if (!code) {
                showAccessGate();
                return false;
            }

            // Validate stored code silently
            try {
                const res  = await fetchWithTimeout('/api/access', {   // 6 s: a captive portal must not hang startup (timeout → offline path below)
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify({ action: 'validate', code })
                }, 6000);
                const data = await res.json();
                if (data.valid) {
                    console.log(`[Access] Welcome, ${data.name}!`);
                    saveAccessCodeCopy(code);   // existing phones get the copy too
                    return true;
                }
                // Forget only on a real rejection: 403 (unknown/revoked), 400 (bad format), or 2xx with valid === false.
                // 429 (too many checks from this network, e.g. shared Wi-Fi) or a server error keeps the code: treated as offline.
                if (!(res.status === 403 || res.status === 400 || (res.ok && data.valid === false))) {
                    console.warn(`[Access] Validation inconclusive (HTTP ${res.status}), keeping the stored code`);
                    return true;
                }
            } catch(e) {
                // Network error — allow app to load (offline tolerance)
                console.warn('[Access] Validation failed (network), allowing offline load');
                return true;
            }

            // Code was invalid / revoked
            forgetAccessCode();
            showAccessGate('🔒 Your access code was revoked. Contact the admin for a new one.');
            return false;
        }

        function showAccessGate(errorMsg) {
            const gate  = document.getElementById('accessGate');
            const input = document.getElementById('accessCodeInput');
            const msg   = document.getElementById('accessGateMsg');
            if (!gate) return;
            gate.style.display = 'flex';
            if (errorMsg && msg) { msg.innerText = errorMsg; msg.style.color = 'var(--danger)'; }
            if (input) {   // the keyboard waits until the start screen is gone (5.69.2)
                input.value = '';
                const t0 = Date.now(), up = () => { const l = document.getElementById('launchScreen'); return !!l && l.style.display !== 'none'; };
                const go = () => { if (up() && Date.now() - t0 < 20000) setTimeout(go, 100); else input.focus(); };
                setTimeout(go, 300);
            }
        }

        function hideAccessGate() {
            const gate = document.getElementById('accessGate');
            if (gate) gate.style.display = 'none';
        }

        async function submitAccessCode() {
            const input  = document.getElementById('accessCodeInput');
            const msg    = document.getElementById('accessGateMsg');
            const btn    = document.getElementById('accessGateBtn');
            const code   = (input?.value || '').trim().toUpperCase();

            if (code.length < 4) {
                msg.innerText   = '⚠️ Access code must be at least 4 characters';
                msg.style.color = 'var(--warn)';
                return;
            }

            msg.innerText   = '🔍 Verifying...';
            msg.style.color = '#8e8e93';
            if (btn) { btn.disabled = true; btn.innerText = 'Checking...'; }

            try {
                const res  = await fetch('/api/access', {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify({ action: 'validate', code })
                });
                const data = await res.json();

                if (data.valid) {
                    msg.innerText   = `✅ Welcome, ${data.name}!`;
                    msg.style.color = 'var(--success)';
                    localStorage.setItem('efb_access_code', code);
                    saveAccessCodeCopy(code);
                    setTimeout(() => {
                        hideAccessGate();
                        initApp();
                    }, 700);
                } else if (res.status === 429) {
                    msg.innerText   = '⏳ Too many attempts from this network. Wait a few minutes and try again.';
                    msg.style.color = 'var(--warn)';
                    if (btn) { btn.disabled = false; btn.innerText = 'Enter →'; }
                } else {
                    msg.innerText   = '❌ Invalid access code. Check it, or ask the admin to resend yours.';
                    msg.style.color = 'var(--danger)';
                    if (btn) { btn.disabled = false; btn.innerText = 'Enter →'; }
                    input.value = '';
                    input.focus();
                }
            } catch(e) {
                msg.innerText   = '⚠️ Could not connect. Check your internet.';
                msg.style.color = 'var(--warn)';
                if (btn) { btn.disabled = false; btn.innerText = 'Enter →'; }
            }
        }

        // ================================================================
        // 9. CORE DATA LOGIC
        // ================================================================
        function quickLoad(code) {
            document.getElementById('icao').value = code;
            loadData();
            const _en = document.getElementById('toggleMultiDashboard')?.checked;
            setTab(_en ? 'weather' : 'metar');
        }

        async function saveDefaultStation() {
            const input = document.getElementById('defaultIcaoInput');
            const val   = input.value.trim().toUpperCase();
            const msg   = document.getElementById('saveMsg');
            if (val.length >= 3) {
                let firstDefault = false; try { firstDefault = !(await Storage.get('efb_default_station')); } catch (e) {}
                await Storage.set('efb_default_station', val);
                msg.innerText = "✅ Saved!"; msg.style.color = "var(--success)";
                showToast(`✅ Default airport set to ${val}`);
                dismissWelcomeOverlay();
                if (document.getElementById('icao').value === "") { document.getElementById('icao').value = val; loadData(); }
                // Load runway options for the new default airport
                loadPreferredRunwaySettings(val);
                if (firstDefault && typeof suggestDashboard === 'function') suggestDashboard(val);   // 5.24.0: next step for new users
            } else { msg.innerText = "⚠️ Invalid ICAO"; msg.style.color = "var(--warn)"; }
            setTimeout(() => { msg.innerText = ""; }, 3000);
        }

        async function loadPreferredRunwaySettings(icao) {
            if (!icao) return;
            const section  = document.getElementById('prefRunwaySection');
            const sel      = document.getElementById('prefRunwaySelect');
            const label    = document.getElementById('prefRunwayIcaoLabel');
            if (!section || !sel) return;
        
            if (label) label.innerText = icao;
        
            try {
                const data    = await secureFetch(`/api/weather?type=station&station=${icao}`);
                const runways = data?.runways || [];
        
                if (runways.length === 0) { section.classList.add('hidden'); return; }
        
                const savedPref = await Storage.get(`efb_pref_rwy_${icao}`) || '';
        
                sel.innerHTML = '<option value="">🔀 Auto — Best for wind</option>';
                runways.forEach(r => {
                    [r.ident1, r.ident2].forEach(ident => {
                        const opt = document.createElement('option');
                        opt.value   = ident;
                        opt.text    = `RWY ${ident}`;
                        opt.selected = (ident === savedPref);
                        sel.appendChild(opt);
                    });
                });
        
                section.classList.remove('hidden');
            } catch(e) {
                section.classList.add('hidden');
            }
        }
        
        async function savePreferredRunway() {
            const icao = document.getElementById('defaultIcaoInput').value.trim().toUpperCase();
            const sel  = document.getElementById('prefRunwaySelect');
            if (!icao || !sel) return;
            const val = sel.value;
            await Storage.set(`efb_pref_rwy_${icao}`, val);
            showToast(val ? `✅ RWY ${val} set as preferred for ${icao}` : `✅ ${icao} will auto-select best runway`);
        
            // If this airport is currently loaded, instantly apply to METAR tab
            const currentIcao = document.getElementById('icao').value.trim().toUpperCase();
            if (currentIcao === icao && stationData) {
                // Apply to both rwySelect (main) and rwySelect2 (weather tab)
                ['rwySelect', 'rwySelect2'].forEach(id => {
                    const rwyEl = document.getElementById(id);
                    if (!rwyEl) return;
                    if (val && rwyEl.querySelector(`option[value="${val}"]`)) {
                        rwyEl.value = val;
                    } else if (!val) {
                        // Auto — recalculate best runway for wind
                        const mv      = getMagVar().value;
                        const isVrb   = (typeof currentWind.dir !== 'number' && currentWind.spd > 0);
                        const safeDir = (typeof currentWind.dir === 'number') ? currentWind.dir : 0;
                        const windMag = safeDir - mv;
                        let bestRwy = null, maxHW = -999;
                        (isVrb ? [] : (stationData.runways || [])).forEach(r => { // VRB: no bogus best runway
                            const h1  = runwayHeadingFor(r.ident1).magnetic;
                            const hw1 = Math.cos((windMag - h1) * (Math.PI / 180)) * currentWind.spd;
                            if (hw1 > maxHW) { maxHW = hw1; bestRwy = r.ident1; }
                            const h2  = runwayHeadingFor(r.ident2).magnetic;
                            const hw2 = Math.cos((windMag - h2) * (Math.PI / 180)) * currentWind.spd;
                            if (hw2 > maxHW) { maxHW = hw2; bestRwy = r.ident2; }
                        });
                        if (bestRwy && rwyEl.querySelector(`option[value="${bestRwy}"]`)) {
                            rwyEl.value = bestRwy;
                        }
                    }
                });
                // Redraw wind rose and runway components with new selection
                drawWindRose();
                renderRunwaysComplex();
                checkMins();
            }
        }
    
        async function resetApp() {
            const mode = localStorage.getItem('efb_storage_mode');
            let message = "⚠️ Factory Reset App?\n\nThis will:\n• Clear all local settings\n• Remove saved airports & preferences\n• Return to the initial setup screen\n";
            if (mode === 'cloud') {
                message += "\n☁️ Your Cloud Backup is NOT deleted.\nYou can restore it with your Backup Code on the next setup screen.";
            } else {
                message += "\nThis cannot be undone.";
            }
            if (!confirm(message)) return;
        
            // 1. Clear localStorage first
            localStorage.clear();
        
            // 2. Close open IndexedDB connection BEFORE deleting — otherwise delete is blocked
            if (EFB_DB.db) {
                EFB_DB.db.close();
                EFB_DB.db = null;
            }
        
            // 3. Delete IndexedDB — handle blocked event so it doesn't silently fail
            await new Promise((resolve) => {
                const req = indexedDB.deleteDatabase('efb_storage_v1');
                req.onsuccess  = () => { console.log('[Reset] IndexedDB deleted ✅'); resolve(); };
                req.onerror    = () => { console.warn('[Reset] IndexedDB delete error');   resolve(); };
                req.onblocked  = () => { console.warn('[Reset] IndexedDB delete blocked'); resolve(); };
            });
        
            showToast('🗑️ App reset — returning to setup...');
            setTimeout(() => location.reload(), 800);
        }

        // Escape hatch for a stuck PWA: drop service workers + app caches (not the
        // map tile cache), keep localStorage/IndexedDB, and reload fresh.
        async function forceAppUpdate() {
            if (!confirm('Force update?\n\nThis reloads the newest version of the app. Your settings and saved data are kept.')) return;
            try {
                if ('serviceWorker' in navigator) {
                    const regs = await navigator.serviceWorker.getRegistrations();
                    await Promise.all(regs.map(r => r.unregister()));
                }
                if (window.caches) {
                    const keys = await caches.keys();
                    await Promise.all(keys.filter(k => k !== 'metar-go-tiles-v1').map(k => caches.delete(k)));
                }
            } catch (e) { console.warn('[ForceUpdate]', e); }
            location.replace('/?u=' + Date.now());
        }

        function renderHistory() {
            const container = document.getElementById('recentHistoryRow');
            container.innerHTML = '';
            const favs    = getFavorites();
            let history = [];
            try { history = JSON.parse(localStorage.getItem('efb_history')) || []; } catch(e) { history = []; }
            if (!Array.isArray(history)) history = [];
            favs.forEach(code => {
                const chip = document.createElement('div');
                chip.className = 'quick-chip fav';
                chip.innerText = '★ ' + code;
                chip.onclick = () => quickLoad(code);
                container.appendChild(chip);
            });
            history.filter(h => !favs.includes(h)).slice(0, 6).forEach(code => {
                const chip = document.createElement('div');
                chip.className = 'quick-chip';
                chip.innerText = code;
                chip.onclick = () => quickLoad(code);
                container.appendChild(chip);
            });
        }

        function addToHistory(icao) {
            let history = [];
            try { history = JSON.parse(localStorage.getItem('efb_history')) || []; } catch(e) { history = []; }
            if (!Array.isArray(history)) history = [];
            history = history.filter(item => item !== icao);
            history.unshift(icao);
            if (history.length > 5) history.pop();
            localStorage.setItem('efb_history', JSON.stringify(history));
            renderHistory();
        }

        // ================================================================
        // 10. FAVORITES
        // ================================================================
        function getFavorites() {
            const local = localStorage.getItem('efb_favorites');
            try { return local ? JSON.parse(local) : []; } catch(e) { return []; }
        }

        async function addFavorite() {
            const input = document.getElementById('favInput');
            const code  = input.value.trim().toUpperCase();
            if (code.length < 3) return;
            let favs = getFavorites();
            if (!favs.includes(code)) {
                favs.push(code);
                await Storage.set('efb_favorites', favs);
                renderFavoritesSettings(); renderHistory();
                showToast(`✅ ${code} added to favorites`);
            }
            input.value = '';
        }

        async function removeFavorite(code) {
            let favs = getFavorites().filter(f => f !== code);
            await Storage.set('efb_favorites', favs);
            renderFavoritesSettings(); renderHistory();
            showToast(`🗑️ ${code} removed`);
        }

        function renderFavoritesSettings() {
            const list = document.getElementById('favSettingsList');
            const favs = getFavorites();
            list.innerHTML = '';
            if (favs.length === 0) {
                list.innerHTML = '<span style="color:var(--sub-text);font-size:12px;font-style:italic;">No favorites added.</span>';
                return;
            }
            favs.forEach(code => {
                const chip = document.createElement('div');
                chip.className = 'quick-chip fav';
                chip.innerHTML = `${code} <span class="chip-del" onclick="removeFavorite('${code}')">✕</span>`;
                list.appendChild(chip);
            });
        }

        // ================================================================
        // 11. GPS LOCATE
        // ================================================================
        function locateUser() {
            const btn = document.querySelector('.search-box button[onclick="locateUser()"]')
                     || document.querySelector('.search-box button');
            btn.innerHTML = '⏳';

            if (!navigator.geolocation) {
                showToast('⚠️ Geolocation not supported on this device');
                btn.innerHTML = '📍';
                return;
            }

            navigator.geolocation.getCurrentPosition(async (pos) => {
                const { latitude: lat, longitude: lon } = pos.coords;
                try {
                    // Nearest stations (the API returns the closest few, whatever the distance)
                    const data = await secureFetch(
                        `/api/weather?type=near&station=${(+lat).toFixed(4)},${(+lon).toFixed(4)}`
                    );

                    if (!data || data.length === 0) {
                        showToast('⚠️ No aviation weather stations found nearby');
                        return;
                    }

                    const nearest = data[0];
                    const icao    = nearest.station.icao;
                    const nm      = Math.round(nearest.nautical_miles);
                    const name    = nearest.station.name || nearest.station.city || icao;

                    document.getElementById('icao').value = icao;
                    loadData();

                    // Friendly toast with airport info and distance
                    showToast(`📍 Nearest: ${icao} — ${name} · ${nm}nm away`);

                    // If there are more results, log them quietly for debugging
                    if (data.length > 1) {
                        console.log(
                            `[GPS Locate] Found ${data.length} stations:`,
                            data.slice(0, 5).map(d =>
                                `${d.station.icao} (${Math.round(d.nautical_miles)}nm)`
                            ).join(', ')
                        );
                    }

                } catch(e) {
                    console.error('GPS locate error:', e);
                    showToast('❌ Error searching for nearby stations — check connection');
                } finally {
                    btn.innerHTML = '📍';
                }

            }, (err) => {
                const msg = err.code === 1
                    ? '🔒 Location permission denied — enable in browser settings'
                    : '❌ GPS unavailable or timed out';
                showToast(msg);
                btn.innerHTML = '📍';
            }, {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 60000   // accept a cached position up to 60s old
            });
        }

        // ================================================================
        // 11b. LOADING SKELETONS
        // ================================================================
        // The forecast in memory belongs to one airport (_tafIcao). It goes, with everything drawn from it, as soon as another airport is opened
        // (loading = true) or when this one has no TAF. Before 5.71.0 the shared briefing, GO / NO-GO, the wind rose slider, the runway strip and the
        // forecast chart went on with the TAF of the airport before.
        let _tafIcao = '', _tafLoading = false;
        function forgetTaf(loading) {
            tafDataCache = null; tafUnitsCache = {}; window._lastTafObj = null; _tafIcao = ''; _tafLoading = !!loading;
            ['', '2'].forEach(s => {
                const el = id => document.getElementById(id + s) || {};
                ['tafBar', 'tafAxis', 'tafIssuedLine'].forEach(id => { el(id).innerHTML = ''; });
                el('tafIssued').innerText = '--';
                ['tafNeedle', 'tafSkyStrip'].forEach(id => { const x = el(id).style; if (x) { if (id === 'tafNeedle') x.display = 'none'; else x.background = ''; } });
                el('tafDetail').classList?.add('hidden');
            });
            ['roseTimeRender', 'renderTrendStrips', 'renderLikelyRunway', 'renderCrosscheck', 'renderGoNoGo'].forEach(f => { try { if (typeof window[f] === 'function') window[f](); } catch (e) { console.warn('[taf]', f, e); } });
            if (typeof spellTell === 'function') spellTell('taf');
        }

        function showLoadingSkeletons() {
            // Reset freq container so renderInfo repopulates on next load
            const fc = document.getElementById('freqContainer');
            if (fc) fc.innerHTML = '';
            const ap = document.getElementById('atisPhones');
            if (ap) ap.innerHTML = '<div style="color:var(--sub-text);font-size:12px;padding:8px;">Loading...</div>';
            // Mirror IDs for weather tab (suffix '2')
            const pairs = [
                ['rawMetar', 'rawMetar2'],
                ['skyLayersContainer', 'skyLayersContainer2'],
            ];
        
            // Raw METAR skeleton
            ['rawMetar', 'rawMetar2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerHTML = `<div class="skeleton" style="height:80px;"></div>`;
            });
        
            // Sky section skeleton
            ['skyLayersContainer', 'skyLayersContainer2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerHTML = `
                    <div class="skeleton-text" style="width:70%;"></div>
                    <div class="skeleton-text" style="width:85%;margin-top:8px;"></div>
                    <div class="skeleton-text" style="width:60%;margin-top:8px;"></div>`;
            });
        
            // Flight rule bars skeleton
            ['', '2'].forEach(sfx => {
                const lc = document.getElementById('labelCeilVal' + sfx);
                const lv = document.getElementById('labelVisVal'  + sfx);
                const gc = document.getElementById('gaugeCeil'    + sfx);
                const gv = document.getElementById('gaugeVis'     + sfx);
                const fm = document.getElementById('frMessage'    + sfx);
                if (lc) lc.innerText = '--';
                if (lv) lv.innerText = '--';
                if (gc) gc.style.width = '0%';
                if (gv) gv.style.width = '0%';
                if (fm) fm.innerText = 'Analyzing conditions...';
            });
        
            ['metarKeyRow', 'metarKeyRow2', 'metarCatBadge', 'metarCatBadge2'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = ''; });
            renderMetarAnswer('load');
            // Value cards skeleton
            ['mWind','mVis','mCeil','mAlt','mTempC'].forEach(base => {
                [base, base + '2'].forEach(id => {
                    const el = document.getElementById(id);
                    if (el) el.innerHTML = '<div class="skeleton" style="height:18px;width:70%;"></div>';
                });
            });
        
            // TAF skeleton
            ['rawTaf', 'rawTaf2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerText = 'Loading forecast...';
            });
            ['tafBar', 'tafBar2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerHTML = `
                    <div class="skeleton" style="height:40px;flex:1;margin-right:4px;"></div>
                    <div class="skeleton" style="height:40px;flex:1;margin-right:4px;"></div>
                    <div class="skeleton" style="height:40px;flex:1;"></div>`;
            });
            document.querySelectorAll('.load-err-banner').forEach(b => b.remove());
        }

        // A failed load must not leave the previous airport's numbers on screen.
        // kind: 'notfound' | 'offline' | 'down' (station request failed — clear everything)
        //       'nometar' | 'metardown' (station found, METAR missing — clear the METAR panes only)
        function showStationFailure(icao, kind) {
            const ic = escHtml(String(icao || '').toUpperCase());
            const T = {
                notfound:  ['❓', `${ic}: station not found`, 'Check the ICAO or IATA code and try again.', false],
                offline:   ['📡', 'No network', 'Weather data needs an internet connection. The calculators in Tools work offline.', true],
                down:      ['🛰', 'Weather service unavailable', 'The data provider is not responding. Try again in a minute.', true],
                nometar:   ['🛰', `No METAR for ${ic}`, 'This station has no current report. Station info and TAF are shown if available.', true],
                metardown: ['🛰', `METAR unavailable for ${ic}`, 'The data provider did not return a report. Try again in a minute.', true],
            }[kind] || ['⚠️', 'Data unavailable', '', true];
            const banner = `<div class="load-err-banner" role="alert"><span class="leb-icon">${T[0]}</span>` +
                `<div class="leb-text"><b>${T[1]}</b><span>${T[2]}</span></div>` +
                (T[3] ? '<button type="button" onclick="loadData(true)">↺ Retry</button>' : '') + '</div>';
            document.querySelectorAll('.load-err-banner').forEach(b => b.remove());
            ['tab-metar', 'tab-weather'].forEach(id => document.getElementById(id)?.insertAdjacentHTML('afterbegin', banner));

            const none = '<div style="color:var(--sub-text);font-size:12px;padding:6px 0;">No data</div>';
            const set = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
            const metarOnly = (kind === 'nometar' || kind === 'metardown');
            ['rawMetar', 'rawMetar2'].forEach(id => set(id, `<div style="color:var(--sub-text);font-size:12px;padding:8px 0;">${T[1]}</div>`));
            ['skyLayersContainer', 'skyLayersContainer2'].forEach(id => set(id, none));
            ['', '2'].forEach(s => {
                const t = (id, v) => { const el = document.getElementById(id + s); if (el) el.innerText = v; };
                t('labelCeilVal', '--'); t('labelVisVal', '--'); t('frMessage', 'No data');
                ['gaugeCeil', 'gaugeVis'].forEach(g => { const el = document.getElementById(g + s); if (el) el.style.width = '0%'; });
                t('valHW', '--'); t('valXW', '--');
            });
            ['mWind', 'mVis', 'mCeil', 'mAlt', 'mTempC', 'mWx'].forEach(b => { set(b, '--'); set(b + '2', '--'); });
            ['metarKeyRow', 'metarKeyRow2', 'metarCatBadge', 'metarCatBadge2'].forEach(id => set(id, ''));
            renderMetarAnswer('none');
            ['mTempF', 'mAge', 'mSpread', 'mHumidity', 'mSpeciBadge'].forEach(b => { set(b, ''); set(b + '2', ''); });
            // Runway list and wind rose: wind is unknown, which is not the same as calm
            ['rwySelect', 'rwySelect2'].forEach(id => set(id, '<option value="">No wind data</option>'));
            ['windRose', 'windRose2'].forEach(id => {
                const c = document.getElementById(id);
                if (c && c.getContext) { const cx = c.getContext('2d'); cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, c.width, c.height); }
            });
            if (metarOnly) return;

            showInfoWithout(icao, T[1] + '.');
            ['nearList', 'nearList2'].forEach(id => set(id, '<span style="color:var(--sub-text);font-size:12px;">No nearby stations.</span>'));
            forgetTaf();
            ['rawTaf', 'rawTaf2'].forEach(id => { const el = document.getElementById(id); if (el) el.innerText = 'No TAF.'; });
            ['tafBar', 'tafBar2'].forEach(id => set(id, ''));
            // 24H trend: keep it only if it was started for THIS airport (known coordinates)
            if (_meteoStartedFor !== String(icao || '').toUpperCase()) {
                _meteoReq++;
                meteoDataCache = null;
                ['meteoCanvas', 'meteoCanvas2'].forEach(id => {
                    const c = document.getElementById(id);
                    if (c && c.getContext) { const cx = c.getContext('2d'); cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, c.width, c.height); }
                });
                ['trendStrips', 'trendStrips2'].forEach(id => set(id, ''));
                ['meteoLoading', 'meteoLoading2'].forEach(id => {
                    const el = document.getElementById(id);
                    if (el) { el.style.display = 'block'; el.innerText = 'No trend data'; }
                });
            }
        }

        // Undo addToHistory/efb_last_icao for a code the provider does not know.
        function forgetBadStation(icao, prevLast) {
            try {
                const h = JSON.parse(localStorage.getItem('efb_history') || '[]');
                if (Array.isArray(h)) localStorage.setItem('efb_history', JSON.stringify(h.filter(x => x !== icao)));
                if (prevLast && prevLast !== icao) localStorage.setItem('efb_last_icao', prevLast);
                else localStorage.removeItem('efb_last_icao');
            } catch (e) {}
            if (typeof renderHistory === 'function') renderHistory();
        }

// ================================================================
        // 12. MAIN DATA LOADER
        // ================================================================
        // The airport opened last: only its answers may be shown (5.71.0). On a slow network the first one's could come after the second one's and
        // stood there under the second one's name, with the second one's runways.
        let _loadIcao = '';
        async function loadData(force = false) {
            if (typeof findCommit === 'function' && !findCommit()) return;   // the airport list is open: take what Enter would take
            const icaoVal = document.getElementById('icao').value;
            if (!icaoVal) return;

            // Hide the Live AWOS buttons until this airport's check passes, so a
            // failed load never leaves the previous airport's button showing.
            _awosLiveReq++;
            _awosLiveIcao = null;
            _awosBtns().forEach(b => b.classList.add('hidden'));

            if (force) {
                // Only this airport's live data. Station info and other airports'
                // caches stay, so a forced refresh costs 2-3 calls, not dozens.
                const ic = icaoVal.trim().toUpperCase(), F = force === 'start' && fastOn() ? window.__fast : null;
                Object.keys(localStorage).forEach(key => {
                    if (F) { const m = /type=(metar|taf)&/.exec(key); if (m && F.fresh(m[1], ic) && Date.now() - JSON.parse(localStorage.getItem(key)).ts < 60000) return; }   // this start has just brought it
                    if (key.startsWith('cache_') && key.includes(ic) && !key.includes('type=station')) askAnew(key);
                });
                console.log(`[Force Refresh] New data wanted for ${ic}`);
            }
            // Reset meteogram interval so new airport gets a fresh timer
            if (window._meteoNowInterval) {
                clearInterval(window._meteoNowInterval);
                window._meteoNowInterval = null;
            }
            
            const icao = icaoVal.toUpperCase();
            _loadIcao = icao;
            const mine = () => _loadIcao === icao;   // false: another airport was opened meanwhile
            const prevLastIcao = localStorage.getItem('efb_last_icao');
            addToHistory(icao);
            localStorage.setItem('efb_last_icao', icao);
            document.getElementById('icao').blur();
            dismissWelcomeOverlay(); 
            document.getElementById('linkSkyVector').href = `https://skyvector.com/airport/${icao}`;
            updateHeaderCat('Loading', '');

            // Reset shared state so stale data from previous airport doesn't leak
            currentWind  = { dir: null, spd: 0, gust: 0, none: true };
            currentMetar = { temp: null, alt: null, altUnit: 'hPa' };
            lastMetarObj = null;
            if (_tafIcao !== icao) forgetTaf(true);
            
            // Show skeletons immediately for instant feedback
            showLoadingSkeletons();
            document.getElementById('nearList').innerHTML = '<span style="color:var(--sub-text);font-size:12px;">Scanning…</span>';

            try {
                // Start the 24H trend right away when coordinates are already known
                // (built-in airport list or saved coordinates) instead of after station data.
                _meteoStartedFor = null;
                try {
                    const early = (typeof getAirportCoords === 'function') ? getAirportCoords(icao) : null;
                    if (early && early.lat != null && early.lon != null) { _meteoStartedFor = icao; fetchMeteogram(early.lat, early.lon, icao); }
                } catch (e) { _meteoStartedFor = null; }

                // "fastload": METAR and TAF are asked for together with the station data when the code is known to exist, and each is shown when it is there
                const fast = fastOn(), ask = t => { const p = secureFetch(`/api/weather?type=${t}&station=${icao}`); p.catch(() => {}); return p; };
                const known = fast && !!((typeof lookupAirport === 'function' && lookupAirport(icao)) || (typeof lookupFrequencies === 'function' && (lookupFrequencies(icao) || []).length) || localStorage.getItem(`cache_/api/weather?type=station&station=${icao}`));
                const pMetar = known ? ask('metar') : null, pTaf = known ? ask('taf') : null;

                // ── PHASE 1: Station data (fastest, ~100ms) ──
                const st = await secureFetch(`/api/weather?type=station&station=${icao}`);
                if (!mine()) return;
                stationData = st;

                // Guard: AVWX may return {error: "..."} on key exhaustion / 500
                if (!stationData || stationData.error) {
                    const errMsg = stationData?.error || 'No response';
                    console.error(`[AVWX] Station error for ${icao}: ${errMsg}`);
                    showInfoWithout(icao, `Station data unavailable (${errMsg}).`);
                    // Null out stationData so downstream guards don't crash
                    stationData = null;
                } else {
                    if (stationData._meta) console.log(`%c[AVWX] Station - Key #${stationData._meta.key_used}`, 'color:#0a84ff;font-weight:bold;');
                    renderInfo(stationData);
                    updateAudioSection(icao);
                    if (typeof _multiMapApplyPending === 'function') _multiMapApplyPending();   // dashboard map waiting for the default airport's position
                    // Populate frequencies directly — not via renderInfo to avoid timing issues
                    const fc = document.getElementById('freqContainer');
                    if (fc) renderInfoFrequencies(stationData, fc);
                }
                
                // ── PHASE 2: Start slow tasks in background (don't block) ──
                if (stationData?.latitude != null && stationData?.longitude != null) {
                    findNearbyStations(stationData.latitude, stationData.longitude);
                    if (_meteoStartedFor !== icao) fetchMeteogram(stationData.latitude, stationData.longitude, icao);
                } else {
                    document.getElementById('nearList').innerHTML =
                        '<span style="color:var(--sub-text);font-size:12px;">No station data — coordinates unavailable.</span>';
                }
                
                fetchMos(icao);   // MOS guidance (US airports only; no card elsewhere)

                // ── PHASE 3: Weather data in parallel - render each as it completes ──
                const showMetar = metarRes => {
                    if (metarRes.status === 'fulfilled' && !metarRes.value.error) {
                        const m = metarRes.value;
                        if (m._meta) console.log(`%c[AVWX] METAR - Key #${m._meta.key_used}`, 'color:#0a84ff;font-weight:bold;');
                        
                        lastMetarObj = m;
                        // Direction: degrees TRUE, 'VRB', or null when not reported (a missing group must not become calm 000 / 0 kt)
                        const _wdv = m.wind_direction?.value, _wdr = String(m.wind_direction?.repr == null ? '' : m.wind_direction.repr).toUpperCase();
                        const _wspdKt = windToKt(m.wind_speed?.value, m.units?.wind_speed);
                        let dirVal = (typeof _wdv === 'number' && isFinite(_wdv)) ? _wdv : null;
                        if (_wdr === 'VRB' || (dirVal === null && _wdr !== '///' && _wspdKt > 0 && m.wind_direction)) dirVal = 'VRB';
                        const windUnit = m.units?.wind_speed;
                        currentWind = {
                            dir:  dirVal,
                            spd:  _wspdKt || 0,
                            gust: windToKt(m.wind_gust?.value,  windUnit) || 0,
                            none: dirVal === null && _wspdKt == null
                        };
                        // 0 °C is a real temperature: only a missing value is unknown (was `|| 15`, which turned 0 °C into 15 °C)
                        const _num = x => (typeof x === 'number' && isFinite(x)) ? x : null;
                        const altVal = _num(m.altimeter?.value) || null;
                        const altUnit = altVal != null && altVal < 200 ? 'inHg' : 'hPa';
                        currentMetar = { temp: _num(m.temperature?.value), alt: altVal, altUnit };

                        // Re-render Info tab PA/DA/ISA with real QNH + OAT
                        if (stationData) renderInfo(stationData);

                        renderMetar(m);
                        renderSkyVisuals(m);
                        renderFlightRuleBar(m);
                        setupRunwaySelect();
                        renderMetarAnswer();   // also without a runway (the wind rose calls it otherwise)
                        // Redraw wind rose with a small delay to ensure canvas is visible
                        // (iOS Safari discards draws on display:none canvases)
                        setTimeout(() => {
                            if (document.getElementById('rwySelect').value) {
                                drawWindRose('windRose');
                                drawWindRoseOnCanvas('windRose2');
                            }
                        }, 80);
                        
                        // Store for trend analysis
                        storeMetarForTrend(icao, m);
                        // ── Sync dashboard card if this airport is tracked ──
                        if (multiAirports.includes(icao)) {
                            fetchMultiAirportData(icao);
                        }
                        
                        updateAwosLiveButton(icao);
                        spellTell('metar', icao);
                    } else {
                        updateHeaderCat('N/A', 'cat-ifr');
                        const why = metarRes.status === 'rejected' ? String(metarRes.reason?.message || '') : String(metarRes.value?.error || '');
                        showStationFailure(icao, /API Error: 40[04]|not found/i.test(why) ? 'nometar' : 'metardown');
                    }
                };
                const showTaf = tafRes => {
                    _tafLoading = false;
                    if (tafRes.status === 'fulfilled') {
                        _tafIcao = icao;
                        const tafData = tafRes.value;
                        if (tafData._meta) console.log(`%c[AVWX] TAF - Key #${tafData._meta.key_used}`, 'color:#0a84ff;font-weight:bold;');
                        renderTaf(tafData);
                        try { tafTrackStation(tafData && Array.isArray(tafData.forecast) && tafData.forecast.length ? icao : null); } catch (e) {}
                    } else {
                        forgetTaf();
                        document.getElementById('rawTaf').innerText = 'No TAF available for this station.';
                        try { tafTrackStation(null); } catch (e) {}
                    }
                    spellTell('taf', icao);
                };
                const jobs = [pMetar || ask('metar'), pTaf || ask('taf')], settled = p => Promise.allSettled([p]).then(r => r[0]);
                const drawn = f => r => { if (!mine()) return; try { f(r); mirrorToWeatherTab(); } catch (e) { console.error('[loadData] Render error:', e); showToast('⚠️ Data loaded but render failed — check console'); } };
                const eachDrawn = fast ? Promise.all([settled(jobs[0]).then(drawn(showMetar)), settled(jobs[1]).then(drawn(showTaf))]) : null;   // "fastload": the METAR does not wait for the TAF

                (eachDrawn || Promise.allSettled(jobs)).then(([metarRes, tafRes]) => {
                    if (!mine()) return;
                    try {
                    if (!fast) { showMetar(metarRes); showTaf(tafRes); }
                    showSourceFooters();   
                    updateUSAirportLinks(icao);
                    updateLocalWxAuthorityButtons(icao);
                    mirrorToWeatherTab();
                    try { localStorage.setItem('efb_last_load_ts', Date.now()); } catch(e) {} // only after a successful load
                    try { if (typeof runwayOnRefresh === 'function') runwayOnRefresh(); } catch (e) {}   // runway scene: a movement after each refresh
                    } catch(renderErr) {
                        console.error('[loadData] Render error:', renderErr);
                        showToast('⚠️ Data loaded but render failed — check console');
                    }
                });;

            } catch(e) {
                console.error('[loadData] Error:', e);
                if (!mine()) return;
                updateHeaderCat('N/A', 'cat-ifr');
                const ic = icao;
                const msg = e?.message?.toLowerCase() || '';
                const isOffline    = !navigator.onLine || msg.includes('fetch') || msg.includes('network');

                const notFound = !isOffline && /api error: 40[04]|station not found|invalid station/.test(msg);
                showStationFailure(ic, isOffline ? 'offline' : notFound ? 'notfound' : 'down');
                if (notFound) forgetBadStation(ic, prevLastIcao);

                if (isOffline && window.__efbOffline) window.__efbOffline.showBanner(null);
            }
        }

        // ================================================================
        // LOCAL WEATHER AUTHORITY LINKS (non-US SIGMET/AIRMET + NOTAM sources)
        // ================================================================
        /** Returns true for US domestic airspace ICAO prefixes (K = CONUS, P = Pacific/Alaska). */
        function isUSAirspace(icao) {
            if (!icao) return false;
            const prefix = icao.charAt(0).toUpperCase();
            return prefix === 'K' || prefix === 'P';
        }

        // ── Live AWOS (https://<icao>.awos.live) — only some US airports have one ──
        // Availability comes from /api/awos-live and is remembered per device
        // (7 days if available, 3 days if not). KMHR is known to have one.
        const AWOS_LIVE_KNOWN = { KMHR: true };
        let _awosLiveIcao = null;
        let _awosLiveReq  = 0;

        function awosLiveUrl(icao) {
            return `https://${String(icao).toLowerCase()}.awos.live/home`;
        }
        function _awosLiveCache() {
            try { return JSON.parse(localStorage.getItem('efb_awos_live_v1') || '{}') || {}; } catch (e) { return {}; }
        }
        function awosLiveCached(icao) {
            if (AWOS_LIVE_KNOWN[icao]) return true;
            const e = _awosLiveCache()[icao];
            if (!e) return null;
            const ttl = e.a ? 7 * 86400000 : 3 * 86400000;
            return (Date.now() - e.t < ttl) ? e.a : null;
        }
        async function checkAwosLive(icao) {
            if (!icao || !/^(K[A-Z0-9]{3}|P[A-Z]{3})$/.test(icao)) return false;
            const cached = awosLiveCached(icao);
            if (cached !== null) return cached;
            try {
                const res = await fetch('/api/awos-live?icao=' + encodeURIComponent(icao));
                if (!res.ok) return false;
                const d = await res.json();
                if (d && !d.unknown && typeof d.available === 'boolean') {
                    const all = _awosLiveCache();
                    all[icao] = { a: d.available, t: Date.now() };
                    try { localStorage.setItem('efb_awos_live_v1', JSON.stringify(all)); } catch (e) {}
                    return d.available;
                }
            } catch (e) {}
            return false;
        }
        // Every AWOS button: the wide ones under the wind rose (raw report on top) and AWOS in the row under the raw METAR.
        function _awosBtns() { return [...document.querySelectorAll('#btnFetchLive, #btnFetchLive2, .js-awos')]; }
        // Show the "Live Sensor" buttons only when this airport has an AWOS Live page.
        async function updateAwosLiveButton(icao) {
            icao = String(icao || '').trim().toUpperCase();
            const btns = _awosBtns();
            const my = ++_awosLiveReq;
            btns.forEach(b => b.classList.add('hidden'));
            _awosLiveIcao = null;
            if (!isUSAirspace(icao)) return;
            const ok = await checkAwosLive(icao);
            if (!ok || my !== _awosLiveReq) return;   // airport changed while checking
            _awosLiveIcao = icao;
            btns.forEach(b => {
                if (!b.classList.contains('js-awos')) b.textContent = `📡 Open Live Sensor View AWOS (${icao})`;
                b.classList.remove('hidden');
            });
        }

        /** Returns the national authority {name,url} for an ICAO (always returns something). */

        function getSigairmetAuthority(icao) {
            if (!icao) return { name: 'your national MET authority', url: 'https://www.icao.int/safety/meteorology/Pages/default.aspx' };
            const prefix = icao.substring(0, 2).toUpperCase();
            const first  = icao.charAt(0).toUpperCase();
            const map = {
                // Taiwan
                RC: { name: 'ANWS Taiwan (www.anws.gov.tw)', url: 'https://www.anws.gov.tw/English/' },
                // Japan
                RJ: { name: 'JMA Japan (www.jma.go.jp)', url: 'https://www.jma.go.jp/bosai/map.html#5/34/137/&elem=sigmet' },
                RO: { name: 'JMA Japan (www.jma.go.jp)', url: 'https://www.jma.go.jp/bosai/map.html#5/34/137/&elem=sigmet' },
                // South Korea
                RK: { name: 'KMA Korea (global.amo.go.kr)', url: 'https://global.amo.go.kr/awo/sigmet' },
                // Hong Kong
                VH: { name: 'HKO (weather.gov.hk)', url: 'https://www.weather.gov.hk/en/aviat/aviation-info.htm' },
                // China
                ZB: { name: 'CAAC China (www.caac.gov.cn)', url: 'http://www.caac.gov.cn' },
                ZG: { name: 'CAAC China (www.caac.gov.cn)', url: 'http://www.caac.gov.cn' },
                ZS: { name: 'CAAC China (www.caac.gov.cn)', url: 'http://www.caac.gov.cn' },
                ZU: { name: 'CAAC China (www.caac.gov.cn)', url: 'http://www.caac.gov.cn' },
                ZW: { name: 'CAAC China (www.caac.gov.cn)', url: 'http://www.caac.gov.cn' },
                ZY: { name: 'CAAC China (www.caac.gov.cn)', url: 'http://www.caac.gov.cn' },
                // UK
                EG: { name: 'UK Met Office (www.metoffice.gov.uk)', url: 'https://www.metoffice.gov.uk/aviation/sigmet' },
                // Germany / Europe
                ED: { name: 'DWD Germany (www.dwd.de)', url: 'https://www.dwd.de/EN/specialusers/aviation/aviation_node.html' },
                // Australia
                YS: { name: 'BoM Australia (www.bom.gov.au)', url: 'https://www.bom.gov.au/aviation/' },
                YM: { name: 'BoM Australia (www.bom.gov.au)', url: 'https://www.bom.gov.au/aviation/' },
                // Canada
                CY: { name: 'Nav Canada (flightplanning.navcanada.ca)', url: 'https://flightplanning.navcanada.ca' },
                CZ: { name: 'Nav Canada (flightplanning.navcanada.ca)', url: 'https://flightplanning.navcanada.ca' },
            };
            // Try 2-letter prefix first, then fall back to ICAO region (first letter)
            const regionFallback = {
                E: { name: 'EUROCONTROL (www.eurocontrol.int)', url: 'https://www.eurocontrol.int/service/in-flight-weather' },
                L: { name: 'EUROCONTROL (www.eurocontrol.int)', url: 'https://www.eurocontrol.int/service/in-flight-weather' },
                V: { name: 'ICAO Asia-Pacific MET (www.icao.int)', url: 'https://www.icao.int/APAC/Pages/default.aspx' },
                R: { name: 'ICAO Asia-Pacific MET (www.icao.int)', url: 'https://www.icao.int/APAC/Pages/default.aspx' },
                F: { name: 'ICAO AFI MET (www.icao.int)', url: 'https://www.icao.int/WACAF/Pages/default.aspx' },
                H: { name: 'ICAO AFI MET (www.icao.int)', url: 'https://www.icao.int/WACAF/Pages/default.aspx' },
                S: { name: 'ICAO SAM MET (www.icao.int)', url: 'https://www.icao.int/SAM/Pages/default.aspx' },
                T: { name: 'ICAO CAR/SAM MET (www.icao.int)', url: 'https://www.icao.int/NACC/Pages/default.aspx' },
            };
            return map[prefix] || regionFallback[first] || { name: 'your national MET authority', url: 'https://www.icao.int/safety/meteorology/Pages/default.aspx' };
        }

        /** Returns {label,url} for non-US airports, or null for US airspace / unknown input. */
        function getLocalWxAuthorityLink(icao) {
            icao = (icao || '').trim().toUpperCase();
            if (icao.length < 3 || isUSAirspace(icao)) return null;
            const a = getSigairmetAuthority(icao);
            return { label: a.name, url: a.url };
        }


        /** Show/hide the "Local authority (non-US)" buttons for the given ICAO. */
        function updateLocalWxAuthorityButtons(icao) {
            const link = getLocalWxAuthorityLink(icao);
            ['localWxAuthorityBtn', 'localWxAuthorityBtn2'].forEach(id => {
                const el = document.getElementById(id);
                if (!el) return;
                el.style.display = link ? 'inline-block' : 'none';
                if (link) { el.title = link.label; el.href = link.url; }
            });
        }

        /** Click handler: resolve the authority from the current ICAO at click time. */
        function openLocalWxAuthority(ev) {
            const icao = (document.getElementById('icao')?.value || '').trim().toUpperCase();
            const link = getLocalWxAuthorityLink(icao);
            if (!link) { if (ev) ev.preventDefault(); return false; }
            if (ev) ev.preventDefault();
            window.open(link.url, '_blank', 'noopener');
            return false;
        }


        function updateAudioSection(icao) {
            const container   = document.getElementById('audioPlayerTarget');
            const label       = document.getElementById('audioLabel');
            const liveAtcBtn = document.getElementById('btnLiveAtc');
            if (liveAtcBtn) {
                liveAtcBtn.onclick = () => showLiveAtcChoice(icao);
                liveAtcBtn.querySelector('span').innerText = `📡 LiveATC (${icao})`;
            }

            // Update Metar-Taf link with current airport
            const metarTafBtn = document.getElementById('btnMetarTaf');
            if (metarTafBtn) {
                metarTafBtn.onclick = () => openExternal(`https://metar-taf.com/${icao}`);
                metarTafBtn.querySelector('span').innerText = `☁️ Metar-Taf.com (${icao})`;
            }

            // Stream configs: [ICAO, labelText, streams[]]
            const streamConfigs = {
                RCTP: { label: "RCTP LIVE STREAMS (TWATC)", streams: [
                    { type: "ATIS",              src: "https://stream.twatc.net/RCTP_ATIS",     color: "var(--accent)" },
                    { type: "RCTP Airport",      src: "https://stream.twatc.net/RCTP_Scan2",    color: "var(--success)" },
                    { type: "Area Control/Approach", src: "https://stream.twatc.net/RCAA_Scan",     color: "var(--success)" },
                    { type: "Radar Control",     src: "https://stream.twatc.net/RCTP_App_Scan", color: "var(--ifr)" },
                    { type: "Strait",            src: "https://stream.twatc.net/RCAA",          color: "var(--mvfr)" }
                ]},
                RCSS: { label: "RCSS LIVE STREAMS", streams: [
                    { type: "ATIS",              src: "https://stream.twatc.net/RCSS_ATIS",     color: "var(--accent)" },
                    { type: "Approach/Ground/Tower/Clearance", src: "https://stream.twatc.net/RCSS_Scan", color: "var(--success)" },
                    { type: "RCSS Airport",      src: "https://stream.twatc.net/RCSS_Scan2",    color: "var(--success)" }
                ]},
                RCKH: { label: "RCKH LIVE STREAMS", streams: [
                    { type: "ATIS",        src: "https://stream.twatc.net/RCKH_ATIS",  color: "var(--accent)" },
                    { type: "ATC SCANNER", src: "https://stream.twatc.net/RCKH_Scan2", color: "var(--success)" }
                ]},
                RCMQ: { label: "RCMQ LIVE STREAMS", streams: [
                    { type: "ATIS", src: "https://stream.twatc.net/RCMQ_ATIS", color: "var(--accent)" }
                ]},
                RCBS: { label: "RCBS LIVE STREAMS", streams: [
                    { type: "ATIS", src: "https://stream.twatc.net/RCBS_ATIS", color: "var(--accent)" }
                ]},
                RCFN: { label: "RCFN LIVE STREAMS", streams: [
                    { type: "ATIS", src: "https://stream.twatc.net/RCFN_ATIS", color: "var(--accent)" }
                ]}
                
            };

            const cfg = streamConfigs[icao];
            if (cfg) {
                label.innerText = cfg.label;
                container.innerHTML = cfg.streams.map(s => `
                    <div style="margin-bottom:12px;">
                        <div class="m-label" style="color:${s.color};">${s.type}</div>
                        <audio controls
                               style="width:100%;height:32px;border-radius:16px;">
                            <source src="${s.src}" type="audio/mpeg">
                        </audio>
                        <div style="display:none;font-size:12px;color:var(--warn);
                                    padding:8px 10px;background:rgba(255,159,10,0.08);
                                    border-radius:8px;border:1px solid rgba(255,159,10,0.25);
                                    align-items:center;justify-content:space-between;gap:8px;">
                            <span>⚠️ Feed currently offline</span>
                            <span style="color:var(--accent);cursor:pointer;font-weight:700;
                                         white-space:nowrap;"
                                  onclick="openExternal('https://www.liveatc.net/search/?icao=${icao}')">
                                Try LiveATC ↗
                            </span>
                        </div>
                    </div>`).join('') +
                    `<div style="font-size:12px;color:var(--sub-text);margin-top:8px;text-align:right;">Source: TWATC.net & LiveATC</div>`;

                // The native onerror only fires on hard HTTP failures. Icecast
                // streams that accept the TCP connection but never send audio
                // frames (offline feed) stall silently forever. Detect that by
                // timing out on 'waiting'/'stalled' before the first 'playing'.
                container.querySelectorAll('audio').forEach(audio => {
                    const fallback = audio.nextElementSibling;
                    let stallTimer = null;
                    let hasPlayed  = false;

                    const showOffline = () => {
                        clearTimeout(stallTimer); stallTimer = null;
                        audio.pause();
                        audio.style.display = 'none';
                        if (fallback) fallback.style.display = 'flex';
                    };

                    const onWaiting = () => {
                        if (hasPlayed) return;
                        if (!stallTimer) stallTimer = setTimeout(showOffline, 15000);
                    };

                    const onPlaying = () => {
                        hasPlayed = true;
                        clearTimeout(stallTimer); stallTimer = null;
                    };

                    audio.addEventListener('error',   showOffline);
                    audio.addEventListener('waiting', onWaiting);
                    audio.addEventListener('stalled', onWaiting);
                    audio.addEventListener('playing', onPlaying);
                    audio.addEventListener('canplay', onPlaying);
                });
            } else {
                label.innerText = "AUDIO STREAMS";
                container.innerHTML = `<div style="color:var(--sub-text);font-size:13px;text-align:center;padding:10px 0;">No direct in-app stream available for ${icao}.<br><span style="font-size:12px;color:var(--sub-text);">Use the LiveATC button below.</span></div>`;
            }
        }

        // ================================================================
        // LIVEATC CHOICE HANDLER
        // ================================================================
        let _liveAtcCurrentIcao = '';
        
        function showLiveAtcChoice(icao) {
            _liveAtcCurrentIcao = icao || '';
            const modal  = document.getElementById('liveAtcChoiceModal');
            const label  = document.getElementById('liveAtcChoiceIcao');
            if (label) label.innerText = icao ? `Airport: ${icao}` : '';
            modal.style.display = 'flex';
        }
        
        function closeLiveAtcChoice() {
            document.getElementById('liveAtcChoiceModal').style.display = 'none';
        }
        
        function openLiveAtcApp() {
            closeLiveAtcChoice();
            // App Store shows "Open" if installed, "Get" if not — no custom scheme needed
            window.location.href = 'https://apps.apple.com/app/id317809458';
        }
        
        function openLiveAtcBrowser() {
            closeLiveAtcChoice();
            openExternal(`https://www.liveatc.net/search/?icao=${_liveAtcCurrentIcao}`);
        }

    
        // ================================================================
        // 15. METEOGRAM
        // ================================================================
        // Meteogram window: past 6 h + next 24 h (30 hourly entries, local-time strings).
        // Hour-of-day repeats inside the window, so "now" is found by absolute time, never by hour-of-day.
        function meteoUtcMs(h, i) {
            const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec((h && h.time && h.time[i]) || '');
            if (!m) return NaN;
            return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - Math.round(stationOffsetSec) * 1000;
        }
        function meteoIndexAt(h, ms) {
            if (!h || !h.time || !h.time.length || !isFinite(ms)) return 0;
            let idx = 0, best = Infinity;
            for (let i = 0; i < h.time.length; i++) {
                const t = meteoUtcMs(h, i);
                if (!isFinite(t)) continue;
                const d = Math.abs(t - ms);
                if (d < best) { best = d; idx = i; }
            }
            return idx;
        }
        function meteoLen(h) { return (h && h.time && h.time.length) || (h && h.temperature_2m && h.temperature_2m.length) || 0; }

        // Real METAR history for the past region (from /api/obs-history); null = not available.
        let obsHistory = null, obsHistoryIcao = '';
        async function fetchObsHistory(icao) {
            obsHistory = null; obsHistoryIcao = '';
            if (!icao) return;
            try {
                const d = await secureFetch('/api/obs-history?icao=' + encodeURIComponent(icao));
                const arr = Array.isArray(d) ? d : (d && Array.isArray(d.obs) ? d.obs : null);
                if (!arr || (typeof stationData !== 'undefined' && stationData && stationData.icao && String(stationData.icao).toUpperCase() !== String(icao).toUpperCase())) return;
                obsHistoryIcao = String(icao).toUpperCase();
                obsHistory = arr.filter(o => o && o.t && isFinite(Date.parse(o.t))).map(o => Object.assign({ ms: Date.parse(o.t) }, o)).sort((a, b) => a.ms - b.ms);
                try { if (lastMetarObj) { renderMetarKeyRow(lastMetarObj); renderMetarAnswer(); } } catch (e) {}   // trend arrows (5.29.0)
                if (meteoDataCache) {
                    drawMeteogram(meteoDataCache, 'meteoCanvas');
                    drawMeteogram(meteoDataCache, 'meteoCanvas2');
                    try { renderTrendStrips(); } catch (e) {}
                }
            } catch (e) { obsHistory = null; }
        }

        // ── MOS guidance (US airports): /api/mos → GFS LAMP hourly + NBM next days ──
        // Model guidance, not a forecast. Weather tab → MOS pill (US airports only),
        // and the classic TAF tab. Top: at-a-glance strips; below: decoded periods.
        // Flight category per hour = worse of ceiling / visibility (server side).
        // Data-age line ("updated 12m ago") for the model panes (MOS, 24H TREND, WINDS), like the
        // METAR age. Amber from warnMin, red from badMin. Repainted every minute and when the app
        // comes back to the screen: display only, no network.
        function _ageTxt(ts) {
            const m = Math.max(0, Math.floor((Date.now() - ts) / 60000));
            return m < 1 ? 'just now' : m < 60 ? m + 'm ago' : Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm ago';
        }
        function _paintAge(el) {
            const ts = +el.dataset.ageTs;
            if (!ts) { el.style.display = 'none'; el.textContent = ''; el.classList.remove('age-warn', 'age-bad'); return; }
            const min = (Date.now() - ts) / 60000, warn = +el.dataset.ageWarn || 60, bad = +el.dataset.ageBad || 180;
            el.textContent = (min >= warn ? '⚠️ ' : '') + (el.dataset.agePrefix || 'Updated ') + _ageTxt(ts);
            el.classList.toggle('age-warn', min >= warn && min < bad);
            el.classList.toggle('age-bad', min >= bad);
            el.style.display = '';
        }
        function setDataAge(id, ts, prefix, warnMin, badMin) {
            const el = typeof id === 'string' ? document.getElementById(id) : id;
            if (!el) return;
            el.dataset.ageTs = ts ? String(ts) : '';
            el.dataset.agePrefix = prefix || '';
            el.dataset.ageWarn = String(warnMin || 60); el.dataset.ageBad = String(badMin || 180);
            _paintAge(el);
        }
        function _paintAges(root) { (root || document).querySelectorAll('.data-age[data-age-ts]').forEach(_paintAge); }
        const _minuteTick = () => { _paintAges(); if (typeof _paintMosNow === 'function') _paintMosNow(); if (typeof renderMetarAnswer === 'function') renderMetarAnswer(); if (typeof _dashListTick === 'function') _dashListTick(); };
        setInterval(_minuteTick, 60000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) _minuteTick(); });

        let mosData = null, mosLocalKnown = false, _mosReq = 0, _mosState = 'none';
        const MOS_RE = /^(K[A-Z0-9]{3}|P[A-Z][A-Z0-9]{2}|T[IJ][A-Z0-9]{2})$/;   // US, Alaska/Hawaii/Pacific, Puerto Rico/USVI
        const MOS_CIG = { 1: 'below 200 ft', 2: '200–400 ft', 3: '500–900 ft', 4: '1,000–1,900 ft', 5: '2,000–3,000 ft', 6: '3,100–6,500 ft', 7: '6,600–12,000 ft', 8: 'above 12,000 ft or none' };
        const MOS_VIS = { 1: 'below ½ SM', 2: '½ to <1 SM', 3: '1 to <2 SM', 4: '2 to <3 SM', 5: '3–5 SM', 6: '6 SM', 7: 'more than 6 SM' };
        // The same LAMP bins in metres / kilometres, for the Settings units (1 ft = 0.3048 m, 1 SM = 1.609 km).
        const MOS_CIG_M = { 1: 'below 60 m', 2: '60–120 m', 3: '150–270 m', 4: '300–580 m', 5: '610–910 m', 6: '940–1,980 m', 7: '2,010–3,660 m', 8: 'above 3,660 m or none' };
        const MOS_VIS_KM = { 1: 'below 0.8 km', 2: '0.8 to <1.6 km', 3: '1.6 to <3.2 km', 4: '3.2 to <4.8 km', 5: '4.8–8 km', 6: '9.7 km', 7: 'more than 9.7 km' };
        const _mosCigTxt = c => (getAltUnit() === 'm' ? MOS_CIG_M : MOS_CIG)[c] || '--';
        const _mosVisTxt = v => (getVisUnit() === 'km' ? MOS_VIS_KM : MOS_VIS)[v] || '--';
        // NBM visibility in statute miles (10 = more than 10 mi) in the chosen unit.
        const _mosVisSM = sm => sm == null ? '--' : getVisUnit() === 'km' ? (sm >= 10 ? '16+ km' : (sm * 1.609).toFixed(1) + ' km') : (sm >= 10 ? '10+ SM' : sm + ' SM');
        // LAMP/NBM temperatures are whole °F: shown in the chosen unit (no F→C→F round trip).
        const _mosT = f => f == null ? null : getTempUnit() === 'f' ? f : Math.round((f - 32) * 5 / 9);
        const _mosNeg = n => n < 0 ? '−' + Math.abs(n) : String(n);
        function _mosTRange(f0, f1) {
            const a = _mosT(f0), b = _mosT(f1), u = getTempUnit() === 'f' ? '°F' : '°C';
            if (a == null) return '--';
            return a === b ? _mosNeg(a) + u : _mosNeg(a) + (a < 0 || b < 0 ? ' to ' : '–') + _mosNeg(b) + u;
        }
        const MOS_OBV = { BR: 'mist', FG: 'fog', HZ: 'haze', BL: 'blowing snow/dust', FU: 'smoke' };
        const MOS_SKY = { CL: 'Clear', FW: 'Few', SC: 'Scattered', BK: 'Broken', OV: 'Overcast' };
        const MOS_SKY_RANK = { CL: 0, FW: 1, SC: 2, BK: 3, OV: 4 };
        const MOS_CAT_RANK = { LIFR: 0, IFR: 1, MVFR: 2, VFR: 3 };
        const MOS_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        function isMosAirport(icao) { return MOS_RE.test(String(icao || '').toUpperCase()); }
        async function fetchMos(icao) {
            const my = ++_mosReq;
            mosData = null; mosLocalKnown = false;
            const us = isMosAirport(icao);
            _mosState = us ? 'loading' : 'none';
            _mosPill(us);
            renderMos();
            if (!us) return;
            try {
                const d = await secureFetch('/api/mos?icao=' + encodeURIComponent(icao));
                if (my !== _mosReq) return;
                if (d && (d.lamp || d.nbm)) { mosData = d; mosLocalKnown = !!meteoDataCache; _mosState = 'ok'; }
                else _mosState = 'empty';
            } catch (e) {
                if (my !== _mosReq) return;
                _mosState = /API Error: 404/.test(e && e.message || '') ? 'empty' : 'error';
            }
            renderMos();
        }
        // MOS pill: only for US airports; leave the pane if the new airport has none.
        function _mosPill(on) {
            const pill = document.getElementById('pillMos');
            if (pill) pill.style.display = on ? '' : 'none';
            const row = pill && pill.parentNode; if (row) row.classList.toggle('has-mos', !!on);
            if (!on && pill && pill.classList.contains('active') && typeof switchWeatherPane === 'function') switchWeatherPane('metar');
        }
        // Hour labels: Zulu, plus airport-local once the 24H trend has given us the offset.
        function _mosHour(iso) {
            const ms = Date.parse(iso);
            return { z: fmtHH(ms) + tzSuffix(), l: '' };   // one label, in the zone the user chose
        }
        // "Today" / "Tomorrow" / weekday by the airport's local date. Until the airport's
        // UTC offset is known (it comes with the 24H trend) say "Fri UTC": a UTC "tomorrow"
        // would be wrong for US evenings.
        function _mosDay(ms) {
            const eff = tzEffective();
            if (eff.mode === 'utc') return fmtDay(ms, eff) + ' UTC';
            const day = x => { const p = tzParts(x, eff); return Math.floor(Date.UTC(p.y, p.mo - 1, p.d) / 86400000); };
            const diff = day(ms) - day(Date.now());
            return diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : fmtDay(ms, eff);
        }
        // NBM sky cover % → nearest okta (12.5 % each) → TAF/METAR words (NWSI 10-813 B-11:
        // SKC 0, FEW 1–2, SCT 3–4, BKN 5–7, OVC 8 oktas). The %→okta rounding is ours.
        function _mosSkyWord(pct) {
            const o = Math.round(pct / 12.5);
            return o === 0 ? 'Clear' : o <= 2 ? 'Few' : o <= 4 ? 'Scattered' : o <= 7 ? 'Broken' : 'Overcast';
        }
        function _mosDir(d) { return d == null ? '--' : String(Math.round(d / 10) * 10 || 360).padStart(3, '0') + '°'; }   // missing ≠ variable
        function _mosWind(r) {
            if (r.wspd == null) return '--';
            if (r.wspd === 0) return 'Calm';
            return _mosDir(r.wdir) + ' ' + windSpeedNum(r.wspd) + (r.gust ? 'G' + windSpeedNum(r.gust) : '') + ' ' + windUnitLabel();
        }
        // NOW line on the LAMP strip: each block is centred on its hour, so now sits (now − first hour) / 1 h + ½ block in.
        // Moved every minute by _paintMosNow (same timer as the data-age lines).
        function _mosNowMark(rows) {
            if (!rows.length) return '';
            return `<div class="mos-now" data-t0="${Date.parse(rows[0].t)}" data-n="${rows.length}" aria-label="Now"><span>NOW</span></div>`;
        }
        function _paintMosNow(root) {
            (root || document).querySelectorAll('.mos-now[data-t0]').forEach(el => {
                const n = +el.dataset.n, x = ((Date.now() - +el.dataset.t0) / 3600000 + 0.5) / n;
                el.hidden = !(x >= -0.5 / n && x <= 1);   // up to an hour before the first block (a run whose first hour is next hour): pinned to the left edge
                el.style.left = (Math.min(1, Math.max(0, x)) * 100).toFixed(2) + '%';
                el.classList.toggle('mos-now-l', x < 0.08); el.classList.toggle('mos-now-r', x > 0.92);   // keep the label inside the strip at the edges
            });
        }
        function _mosCat(cat) { return cat ? `<b class="mos-c-${cat}">${cat}</b>` : 'N/A'; }
        // Rows to show: LAMP for the next 25 h (hourly), then NBM after the last LAMP hour.
        function _mosRows() {
            const d = mosData, now = Date.now();
            const lampAll = (d && d.lamp && d.lamp.rows) || [];
            const li = lampAll.map((r, i) => i).filter(i => Date.parse(lampAll[i].t) > now - 3600000).slice(0, 25);
            const lastLamp = li.length ? Date.parse(lampAll[li[li.length - 1]].t) : now - 3600000;
            const nbmAll = (d && d.nbm && d.nbm.rows) || [];
            const ni = nbmAll.map((r, i) => i).filter(i => Date.parse(nbmAll[i].t) > lastLamp).slice(0, 24);
            return { lampAll, li, nbmAll, ni };
        }
        // Group consecutive hours with the same flight category into periods (≤6 h LAMP, ≤12 h NBM).
        function _mosPeriods(R) {
            const items = R.li.map(i => ({ k: 'l', i, r: R.lampAll[i], step: 1 })).concat(R.ni.map((i, n) => {
                const r = R.nbmAll[i], nx = R.nbmAll[R.ni[n + 1]];
                return { k: 'n', i, r, step: nx ? Math.max(1, Math.round((Date.parse(nx.t) - Date.parse(r.t)) / 3600000)) : 3 };
            }));
            // 1) runs of the same source + category; 2) long runs split into even chunks (no 1-h leftovers)
            const runs = [];
            for (const it of items) {
                const p = runs[runs.length - 1];
                if (p && p.k === it.k && p.cat === it.r.cat) p.items.push(it); else runs.push({ k: it.k, cat: it.r.cat, items: [it] });
            }
            const out = [];
            for (const run of runs) {
                const hrs = run.items.reduce((a, x) => a + x.step, 0), cap = run.k === 'l' ? 6 : 12;
                const n = Math.max(1, Math.ceil(hrs / cap)), per = Math.ceil(run.items.length / n);
                for (let j = 0; j < run.items.length; j += per) {
                    const its = run.items.slice(j, j + per), last = its[its.length - 1];
                    out.push({ k: run.k, cat: run.cat, start: Date.parse(its[0].r.t), end: Date.parse(last.r.t) + last.step * 3600000, items: its });
                }
            }
            return out;
        }
        function _mosPeriodHtml(p, n, total) {
            const rows = p.items.map(x => x.r), L = p.k === 'l';
            const hs = _mosHour(new Date(p.start).toISOString()), he = _mosHour(new Date(p.end).toISOString());
            const range = (a, b, u) => a == null ? '--' : (a === b ? a + u : a + '–' + b + u);
            const minmax = f => { const v = rows.map(f).filter(x => x != null); return v.length ? [Math.min(...v), Math.max(...v)] : [null, null]; };
            const lines = [];
            // Wind: speed range, direction of the strongest hour, highest gust
            const [w0, w1] = minmax(r => r.wspd);
            const strongest = rows.reduce((b, r) => (r.wspd != null && (!b || r.wspd > b.wspd)) ? r : b, null);
            const g = minmax(r => r.gust)[1];
            const wu = ' ' + windUnitLabel();
            lines.push(['Wind', w1 == null ? '--' : w1 === 0 ? 'Calm' : `${_mosDir(strongest && strongest.wdir)} at ${range(windSpeedNum(w0), windSpeedNum(w1), wu)}${g ? `, gusts ${windSpeedNum(g)}${wu}` : ''}`]);
            if (L) {
                const worstVis = rows.reduce((b, r) => (r.vis != null && (b == null || r.vis < b.vis)) ? r : b, null);
                const lowCig = rows.reduce((b, r) => (r.cig != null && (b == null || r.cig < b.cig)) ? r : b, null);
                const obv = rows.map(r => r.obv).filter(Boolean)[0];
                lines.push(['Visibility', (worstVis ? _mosVisTxt(worstVis.vis) : '--') + (obv ? ', ' + (MOS_OBV[obv] || obv) : '')]);
                lines.push(['Ceiling', lowCig ? _mosCigTxt(lowCig.cig) : '--']);
                const sky = rows.map(r => r.sky).filter(Boolean).sort((a, b) => MOS_SKY_RANK[b] - MOS_SKY_RANK[a])[0];
                if (sky) lines.push(['Sky', MOS_SKY[sky]]);
                const pp = minmax(r => r.ppo != null ? r.ppo : r.pop1)[1];
                if (pp != null) lines.push(['Precip chance', pp + '%']);
                const lt = minmax(r => r.lightning)[1];
                if (lt != null) lines.push(['Lightning chance', lt + '%' + (lt >= 10 ? ' ⚡' : '')]);
                const worstC = rows.map(r => r.ccat).filter(Boolean).sort((a, b) => MOS_CAT_RANK[a] - MOS_CAT_RANK[b])[0];
                if (worstC && worstC !== p.cat) lines.push(['If precip', _mosCat(worstC)]);
            } else {
                const vmin = minmax(r => r.visSM)[0], cmin = minmax(r => r.cigFt == null || r.cigFt < 0 ? null : r.cigFt)[0];
                lines.push(['Visibility', _mosVisSM(vmin)]);
                lines.push(['Ceiling', cmin == null ? (rows.some(r => r.cigFt != null) ? 'None' : '--') : formatAltDisplay(cmin)]);
                const skyMax = minmax(r => r.skyPct)[1];
                const base = minmax(r => r.baseFt == null || r.baseFt < 0 ? null : r.baseFt)[0];
                if (skyMax != null) {
                    const w = _mosSkyWord(skyMax);
                    lines.push(['Sky', `${w} (${skyMax}%)${base != null && w !== 'Clear' ? `, base ${formatAltDisplay(base)}` : ''}`]);
                    // NBM forecasts ceiling, sky cover and cloud base separately: a broken/overcast sky with a
                    // base under the ceiling (or no ceiling) happens in its data. Say so instead of looking wrong.
                    if ((w === 'Broken' || w === 'Overcast') && base != null && (cmin == null || base < cmin))
                        lines.push(['Note', `NBM forecasts the ceiling and the cloud base separately; here they disagree. The category uses the ceiling. Treat a ${w.toLowerCase()} layer at ${formatAltDisplay(base)} as possible.`]);
                }
                const pp = minmax(r => r.pop6)[1];
                if (pp != null) lines.push(['Precip chance (6 h)', pp + '%']);
                const ts = minmax(r => r.tstm3)[1];
                if (ts != null) lines.push(['Thunder chance', ts + '%' + (ts >= 10 ? ' ⚡' : '')]);
            }
            const [t0, t1] = minmax(r => r.tmpF), [d0, d1] = minmax(r => r.dptF);
            if (t0 != null) lines.push(['Temperature', _mosTRange(t0, t1)]);
            if (d0 != null) lines.push(['Dewpoint', _mosTRange(d0, d1)]);
            const head = `${_mosDay(p.start)} ${hs.z}–${he.z}${hs.l ? ` <span>${hs.l}–${he.l} local</span>` : ''}`;
            return `<div class="mos-period" data-p="${n}"><div class="mos-p-head"><button type="button" class="mos-p-nav" data-nav="-1" aria-label="Previous period"${n === 0 ? ' disabled' : ''}>‹</button><span class="mos-p-when">${head}</span><span class="mos-p-cat mos-bg-${p.cat || 'NA'}">${p.cat || 'N/A'}</span><button type="button" class="mos-p-nav" data-nav="1" aria-label="Next period"${n === total - 1 ? ' disabled' : ''}>›</button></div>
                <div class="mos-p-body">${lines.map(([k, v]) => `<div class="mos-p-k">${k}</div><div class="mos-p-v">${v}</div>`).join('')}</div>
                <div class="mos-p-src">${L ? 'GFS LAMP' : 'NBM'}</div></div>`;
        }
        // Day labels above a strip: first cell and wherever the day changes.
        function _mosDayRow(rows, cols) {
            let prev = null;
            return `<div class="mos-grid mos-days"${cols ? ` style="grid-template-columns:repeat(${cols},1fr)"` : ''}>` + rows.map(r => {
                const d = _mosDay(Date.parse(r.t)); const lbl = d !== prev ? d : ''; prev = d;
                return `<div>${lbl ? '<b>' + lbl + '</b>' : ''}</div>`;
            }).join('') + '</div>';
        }
        function renderMos() {
            const hosts = [document.getElementById('mosCard'), document.getElementById('mosCard2')].filter(Boolean);
            const status = document.getElementById('mosPaneStatus');
            const d = mosData;
            if (status) {
                status.style.display = d ? 'none' : '';
                status.textContent = _mosState === 'loading' ? 'Loading MOS guidance…'
                    : _mosState === 'empty' ? 'No MOS guidance for this airport: the National Weather Service does not issue it here. Try a nearby larger airport.'
                    : _mosState === 'error' ? 'MOS guidance is unavailable right now. Try again later.'
                    : 'MOS guidance is available for US airports only.';
            }
            if (!d) { hosts.forEach(h => { h.innerHTML = ''; h.style.display = 'none'; }); return; }
            const R = _mosRows();
            let html = `<div class="mos-head"><span class="mos-title">MOS GUIDANCE · ${escHtml(d.icao || '')}</span><span class="mos-head-r"><span class="mos-badge">MODEL · NOT A TAF</span><button type="button" class="guide-q" onclick="openGuide('mos')" aria-label="How to read MOS guidance" title="How to read MOS guidance">?</button></span></div>`;
            // Age of the newest model run: LAMP runs every hour (amber after 3 h); NBM-only airports use the NBM run.
            const ageRun = d.lamp && d.lamp.run ? ['LAMP', d.lamp.run, 180, 360] : d.nbm && d.nbm.run ? ['NBM', d.nbm.run, 600, 960] : null;
            if (ageRun) html += `<div class="data-age mos-age" data-age-ts="${Date.parse(ageRun[1]) || ''}" data-age-prefix="${ageRun[0]} run ${fmtHH(Date.parse(ageRun[1]))}00${tzSuffix()} · " data-age-warn="${ageRun[2]}" data-age-bad="${ageRun[3]}"></div>`;
            // Source (IEM) down: the server sent the last good run it kept (up to 12 h old). Say so plainly.
            if (d.stale) html += `<div class="mos-stale" role="status">⚠️ The MOS source is down right now. This is the last run we saved — check its age above. Hours already past are hidden.</div>`;
            // IEM down: LAMP came straight from NOAA's bulletin (next 25 h; NBM days not available from there).
            else if (d.backup) html += `<div class="mos-backup" role="status">Backup source: NWS LAMP direct from NOAA (usual source is down). Next 25 h only; no NBM days.</div>`;
            if (R.li.length) {
                const rows = R.li.map(i => R.lampAll[i]);
                const cats = rows.map(r => r.cat);
                const worst = ['LIFR', 'IFR', 'MVFR', 'VFR'].find(c => cats.includes(c));
                const wi = rows.findIndex(r => r.cat === worst);
                let sum;
                if (!worst) sum = 'Flight category not available';
                else if (worst === 'VFR') sum = `${_mosCat('VFR')} for the next ${rows.length} h`;
                else if (cats.every(c => c === worst)) sum = `${_mosCat(worst)} for the next ${rows.length} h`;
                else {
                    const when = r => { const h = _mosHour(r.t); return `${_mosDay(Date.parse(r.t)).replace(/^To/, 'to')} ${h.z}${h.l ? ' (' + h.l + ' local)' : ''}`; };
                    const better = (from, than) => rows.findIndex((r, k) => k > from && r.cat && MOS_CAT_RANK[r.cat] > MOS_CAT_RANK[than]);
                    // The worst category can come and go: "until" is the first better hour after its LAST hour.
                    let lastW = -1; cats.forEach((c, k) => { if (c === worst) lastW = k; });
                    if (wi === 0) {
                        // Worst now, better later: say when it improves (the question a pilot asks), and if it comes back.
                        const b = better(0, worst), again = b > 0 ? cats.findIndex((c, k) => k > b && c === worst) : -1;
                        sum = `${_mosCat(worst)} now: ceiling ${_mosCigTxt(rows[0].cig)}, vis ${_mosVisTxt(rows[0].vis)}` + (b > 0 ? ` → ${_mosCat(rows[b].cat)} from ${when(rows[b])}` : '')
                            + (again > 0 ? `, ${_mosCat(worst)} again from ${when(rows[again])}` : '');
                    } else {
                        const lowest = rows[wi], steady = cats.slice(wi, lastW + 1).every(c => c === worst);
                        const e = better(lastW, worst), he = e > 0 ? _mosHour(rows[e].t) : null;
                        const span = steady ? (he ? ' until ' + he.z : '') : (he ? ', on and off until ' + he.z : ', on and off');
                        sum = `${rows[0].cat ? _mosCat(rows[0].cat) + ' now' : 'Now'} → ${_mosCat(worst)} from ${when(lowest)}${span}: ceiling ${_mosCigTxt(lowest.cig)}, vis ${_mosVisTxt(lowest.vis)}`;
                    }
                }
                const showCond = rows.some(r => r.ccat && r.ccat !== r.cat);
                const ticks = rows.map((r, k) => { if (k % 3) return '<div></div>'; const h = _mosHour(r.t); return `<div class="mos-tick">${h.z}${h.l ? '<span>' + h.l + '</span>' : ''}</div>`; }).join('');
                const wind = rows.map((r, k) => k % 3 ? '<div></div>' : `<div class="mos-wind">${r.wspd == null ? '--' : r.wspd === 0 ? 'CALM' : _mosDir(r.wdir).replace('°', '') + '<br>' + windSpeedNum(r.wspd) + (r.gust ? '<em>G' + windSpeedNum(r.gust) + '</em>' : '')}</div>`).join('');
                const anyLtg = rows.some(r => r.lightning != null && r.lightning >= 10);
                const pk = rows.reduce((b, r) => { const p = r.ppo != null ? r.ppo : r.pop1; return (p != null && (b == null || p > b.p)) ? { p, t: r.t } : b; }, null);
                const pbars = rows.map(r => { const p = r.ppo != null ? r.ppo : r.pop1; const l = r.lightning != null && r.lightning >= 10; return `<div class="mos-pcol${p == null ? ' mos-pna' : ''}">${l ? '<i class="mos-ltg" title="Lightning ' + r.lightning + '%">⚡</i>' : ''}${p == null ? '' : `<div class="mos-pbar" style="height:${Math.max(1, p)}%"></div>`}</div>`; }).join('');
                html += `<div class="mos-sub">GFS LAMP · hourly steps · new run every hour</div>
                    <div class="mos-sum">${sum}</div>
                    ${_mosDayRow(rows)}
                    <div class="mos-strip"><div class="mos-grid">${rows.map((r, k) => `<div class="mos-cell mos-bg-${r.cat || 'NA'}" data-k="l" data-i="${R.li[k]}"></div>`).join('')}</div>${_mosNowMark(rows)}</div>
                    ${showCond ? `<div class="mos-lbl">IF PRECIPITATION OCCURS</div><div class="mos-grid mos-cond">${rows.map((r, k) => `<div class="mos-cell mos-bg-${r.ccat || 'NA'}" data-k="l" data-i="${R.li[k]}"></div>`).join('')}</div>` : ''}
                    <div class="mos-grid">${ticks}</div>
                    <div class="mos-lbl">WIND (° / ${windUnitLabel()})</div><div class="mos-grid">${wind}</div>
                    <div class="mos-lbl">CHANCE OF PRECIP${pk && pk.p > 0 ? ' · PEAK ' + pk.p + '% AT ' + _mosHour(pk.t).z : ''}${anyLtg ? ' · ⚡ LIGHTNING ≥10%' : ''}</div><div class="mos-grid mos-pr">${pbars}</div>`;
            }
            if (R.ni.length) {
                const rows = R.ni.map(i => R.nbmAll[i]);
                const n = rows.length;
                const ticks = rows.map(r => `<div class="mos-tick">${fmtHH(Date.parse(r.t))}</div>`).join('');
                html += `<div class="mos-lbl mos-nbm-lbl">NEXT DAYS · NBM (National Blend of Models), ${n > 1 ? Math.round((Date.parse(rows[1].t) - Date.parse(rows[0].t)) / 3600000) + '-hourly' : ''}, ${escHtml(tzSuffix().trim())}</div>
                    ${_mosDayRow(rows, n)}
                    <div class="mos-grid mos-grid-n" style="grid-template-columns:repeat(${n},1fr)">${rows.map((r, k) => `<div class="mos-cell mos-bg-${r.cat || 'NA'}" data-k="n" data-i="${R.ni[k]}"></div>`).join('')}</div>
                    <div class="mos-grid" style="grid-template-columns:repeat(${n},1fr)">${ticks}</div>`;
            }
            const periods = _mosPeriods(R);
            html += `<div class="mos-leg"><span class="mos-bg-VFR">VFR</span><span class="mos-bg-MVFR">MVFR</span><span class="mos-bg-IFR">IFR</span><span class="mos-bg-LIFR">LIFR</span><span class="mos-hint">Tap a block for that time</span></div>`;
            if (periods.length) html += `<div class="mos-pslot"></div>`;
            html += `<div class="mos-foot">Computer guidance from NWS models (GFS LAMP, NBM) via the Iowa Environmental Mesonet (Iowa State University). Supplemental only: not an official forecast. Use the TAF where one exists.</div>`;
            // One decoded card, for the selected time, right under the strips (starts on "now").
            const show = (h, pi, cell) => {
                const slot = h.querySelector('.mos-pslot'); if (!slot || !periods[pi]) return;
                h.dataset.p = pi;
                slot.innerHTML = _mosPeriodHtml(periods[pi], pi, periods.length);
                h.querySelectorAll('.mos-sel, .mos-inp').forEach(x => x.classList.remove('mos-sel', 'mos-inp'));
                periods[pi].items.forEach(x => h.querySelectorAll(`.mos-cell[data-k="${x.k}"][data-i="${x.i}"]`).forEach(c => c.classList.add('mos-inp')));
                if (cell) h.querySelectorAll(`.mos-cell[data-k="${cell.dataset.k}"][data-i="${cell.dataset.i}"]`).forEach(c => c.classList.add('mos-sel'));
            };
            hosts.forEach(h => {
                h.innerHTML = html; h.style.display = ''; _paintAges(h); _paintMosNow(h);
                const keep = +h.dataset.p; show(h, (keep >= 0 && keep < periods.length && h.dataset.mosIcao === d.icao) ? keep : 0, null);
                h.dataset.mosIcao = d.icao || '';
                h.onclick = e => {
                    const nav = e.target.closest('.mos-p-nav');
                    if (nav) { if (!nav.disabled) show(h, Math.max(0, Math.min(periods.length - 1, (+h.dataset.p || 0) + +nav.dataset.nav)), null); return; }
                    const c = e.target.closest('.mos-cell[data-k]'); if (!c) return;
                    const pi = periods.findIndex(p => p.k === c.dataset.k && p.items.some(x => x.i === +c.dataset.i));
                    if (pi >= 0) show(h, pi, c);
                };
            });
        }

        // 24H trend data. Speed-ups: starts as soon as coordinates are known (see
        // loadData), fetches past observations in parallel, and keeps the last model
        // run per location on the device (20 min fresh; up to 3 h shown while refreshing).
        let _meteoReq = 0, _meteoStartedFor = null;
        const METEO_FRESH_MS = 20 * 60000, METEO_STALE_MS = 3 * 3600000;
        function _meteoCacheKey(lat, lon) { return `efb_meteo_${Number(lat).toFixed(2)}_${Number(lon).toFixed(2)}`; }
        function _meteoCacheGet(lat, lon) {
            try { const o = JSON.parse(localStorage.getItem(_meteoCacheKey(lat, lon)) || 'null'); return (o && o.data && o.ts) ? o : null; } catch (e) { return null; }
        }
        function _meteoCachePut(lat, lon, data) {
            try {
                localStorage.setItem(_meteoCacheKey(lat, lon), JSON.stringify({ ts: Date.now(), data }));
                const keys = Object.keys(localStorage).filter(k => k.startsWith('efb_meteo_'));
                if (keys.length > 6) keys.map(k => [k, (JSON.parse(localStorage.getItem(k) || '{}').ts) || 0])
                    .sort((a, b) => a[1] - b[1]).slice(0, keys.length - 6).forEach(([k]) => localStorage.removeItem(k));
            } catch (e) { /* storage full: caching is optional */ }
        }
        function _meteoApply(data, icao, ts) {
            stationOffsetSec = data.utc_offset_seconds || 0;
            stationTzName = typeof data.timezone === 'string' && /^[A-Za-z_]+(\/[A-Za-z0-9_+\-]+)*$/.test(data.timezone) && data.timezone !== 'GMT' ? data.timezone : '';
            if (tzMode() === 'airport') setTimeout(tzRefresh, 0);
            updateSunDisplay();
            if (mosData) { mosLocalKnown = true; renderMos(); }   // local-time labels on the MOS card
            if (!data.hourly) return false;
            meteoDataCache = data.hourly;
            setDataAge('trendAge', ts || Date.now(), 'Model data · downloaded ', 60, 180);
            if (typeof spellTell === 'function') spellTell('zone');   // the airport's own time is known now
            const l1 = document.getElementById('meteoLoading'), l2 = document.getElementById('meteoLoading2');
            if (l1) l1.style.display = 'none';
            if (l2) l2.style.display = 'none';
            setTimeout(() => { drawMeteogram(meteoDataCache); drawMeteogram2(meteoDataCache); }, 50);
            try { renderTrendStrips(); } catch (e) { console.warn('[trend]', e); }
            omDetailsIdx = meteoIndexAt(data.hourly, Date.now());
            renderWindsAloftTable();
            return true;
        }

        let _meteoRetried = false, _meteoLast = null;
        // Failure state in BOTH chart areas (TAF tab and 24H TREND pane) with a Retry button.
        function _meteoShowError() {
            ['meteoLoading', 'meteoLoading2'].forEach(id => {
                const el = document.getElementById(id);
                if (!el) return;
                el.style.display = 'block';
                el.innerHTML = '⚠️ Trend data unavailable<br><button onclick="retryMeteogram()" style="margin-top:8px;background:var(--accent,#0a84ff);border:none;color:var(--th-on-accent, #fff);padding:6px 14px;border-radius:8px;font-weight:700;font-size:12px;cursor:pointer;">↻ Retry</button>';
            });
        }
        function retryMeteogram() {
            const a = _meteoLast || (stationData && stationData.latitude != null ? { lat: stationData.latitude, lon: stationData.longitude, icao: stationData.icao } : null);
            if (!a) return;
            _meteoRetried = false;
            fetchMeteogram(a.lat, a.lon, a.icao);
        }
        // Called when the 24H TREND pane opens: try again if nothing has loaded yet.
        function ensureMeteogram() { if (!meteoDataCache && (_meteoLast || stationData)) retryMeteogram(); }

        async function fetchMeteogram(lat, lon, icao) {
            const my = ++_meteoReq;
            if (!_meteoLast || _meteoLast.icao !== icao) _meteoRetried = false;
            _meteoLast = { lat, lon, icao };
            // Winds aloft in parallel with the trend (it used to wait for the trend to arrive). Pane open: the full load.
            if (typeof ensureWindsGrid === 'function') ensureWindsGrid(false, document.getElementById('weather-winds-pane')?.style.display !== '');
            const loader = document.getElementById('meteoLoading');
            meteoDataCache = null;
            setDataAge('trendAge', 0);
            fetchObsHistory(icao);                              // in parallel with the model data
            const cached = _meteoCacheGet(lat, lon);
            const age = cached ? Date.now() - cached.ts : Infinity;
            if (cached && age < METEO_STALE_MS) _meteoApply(cached.data, icao, cached.ts);   // instant chart
            if (cached && age < METEO_FRESH_MS) return;         // fresh enough: no network call
            if (!meteoDataCache) {
                ['meteoLoading', 'meteoLoading2'].forEach(id => { const el = document.getElementById(id); if (el) { el.style.display = 'block'; el.innerText = 'Loading…'; } });
            }
            try {
                const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,dewpoint_2m,precipitation_probability,lifted_index,freezing_level_height,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,temperature_925hPa,windspeed_925hPa,winddirection_925hPa,temperature_850hPa,windspeed_850hPa,winddirection_850hPa,temperature_700hPa,windspeed_700hPa,winddirection_700hPa,temperature_500hPa,windspeed_500hPa,winddirection_500hPa,relative_humidity_2m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,cape,precipitation,visibility,windspeed_250hPa,winddirection_250hPa,temperature_250hPa&wind_speed_unit=kn&past_hours=6&forecast_hours=24&timezone=auto`;
                const res  = await fetchWithTimeout(url, {}, 10000);
                const data = await res.json();
                if (my !== _meteoReq) return;                   // airport changed meanwhile
                if (data.hourly) { _meteoCachePut(lat, lon, data); _meteoApply(data, icao, Date.now()); }
            } catch(e) {
                console.error("Meteo Error:", e);
                if (my !== _meteoReq || meteoDataCache) return;
                if (!_meteoRetried) {                           // one automatic retry (cold start / network warm-up)
                    _meteoRetried = true;
                    setTimeout(() => { if (my === _meteoReq && !meteoDataCache) fetchMeteogram(lat, lon, icao); }, 2000);
                    return;
                }
                _meteoShowError();
            }
        }

        // Winds-aloft table (#windsAloftTable / #windsAloftTable2) for the current hour. Display units follow the Settings prefs.
        function renderWindsAloftTable() {
            const h = meteoDataCache;
            if (!h) return;
            const idx = omDetailsIdx;
            const windNote  = (t, s, rh) => { if (t != null && t <= 0 && t > -20 && (rh == null || rh >= WA_ICE_RH)) return '❄ Icing possible'; if (t != null && t <= -20) return '🧊 Ice crystals'; if (s >= 50) return '⚠ Strong winds'; if (s >= 30) return 'Mod winds'; return 'Normal'; };
            const noteColor = (t, s, rh) => { if (t != null && t <= 0 && t > -20 && (rh == null || rh >= WA_ICE_RH)) return 'var(--warn)'; if (s >= 50) return 'var(--danger)'; if (s >= 30) return 'var(--mvfr)'; return 'var(--sub-text)'; };
            const isaAt    = ft  => 15 - (2 * ft / 1000);
            const isaDev   = (temp, ft) => temp != null ? +(temp - isaAt(ft)).toFixed(1) : null;
            const isaColor = dev => dev == null ? '#555' : dev > 5 ? 'var(--warn)' : dev < -5 ? '#0a84ff' : '#32d74b';
            const arrowSvgSm = (dir, spd) => {
                if (dir == null) return '';
                const col = spd >= 50 ? '#ff453a' : spd >= 30 ? '#ff9f0a' : '#0a84ff';
                return `<svg width="12" height="12" viewBox="0 0 14 14" style="display:inline-block;vertical-align:middle;margin-right:2px;flex-shrink:0"><g transform="translate(7,7) rotate(${dir})"><line x1="0" y1="5" x2="0" y2="-5" stroke="${col}" stroke-width="1.5" stroke-linecap="round"/><polygon points="0,-6.5 -2,-3 2,-3" fill="${col}"/></g></svg>`;
            };
            const renderAloftRow = (level, dir, spd, temp, ft, lv, rh) => {
                const isa  = isaDev(temp, ft);
                const isaS = isa != null ? `${isa >= 0 ? '+' : ''}${tempDeltaNum(isa)}°${getTempUnit() === 'f' ? 'F' : ''}` : '--';   // column header says ISA
                const lvlTxt = getAltUnit() === 'm' ? formatAltDisplay(ft, { approx: true }) : `${ft.toLocaleString('en-US')} ft`;
                ['', '2'].forEach(sfx => {
                    const wEl = document.getElementById(`wind${level}${sfx}`);
                    const tEl = document.getElementById(`temp${level}${sfx}`);
                    const nEl = document.getElementById(`note${level}${sfx}`);
                    const iEl = document.getElementById(`isa${level}${sfx}`);
                    if (wEl && wEl.previousElementSibling) wEl.previousElementSibling.textContent = lvlTxt;
                    if (wEl) wEl.innerHTML = lv ? 'LT VAR' : arrowSvgSm(dir, spd) + (dir != null ? `${String(Math.round(dir)).padStart(3,'0')}°/${escHtml(formatWindSpeed(spd))}` : '--');
                    if (tEl) { tEl.textContent = temp != null ? tempStr(temp) : '--'; tEl.style.color = (temp != null && temp <= 0) ? 'var(--warn)' : '#ccc'; }
                    if (nEl) { nEl.textContent = windNote(temp, spd, rh);  nEl.style.color = noteColor(temp, spd, rh); }
                    if (iEl) { iEl.textContent = isaS; iEl.style.color = isaColor(isa); }
                });
            };
            // Same model, method and numbers as the WINDS table, at the hour picked on the chart.
            const ms = meteoUtcMs(h, idx), have = !!waAloftSet();
            [['3k', 3000], ['6k', 6000], ['12k', 12000]].forEach(([lvl, ft]) => {
                const w = waAloftAt(ms, ft);
                renderAloftRow(lvl, w ? w.dir : null, w ? w.spd : null, w ? w.t : null, ft, !!(w && w.lv), w ? w.rh : null);
            });
            const srcTxt = have ? `WINDS DATA · ${_waModelInfo(_waModel).label.toUpperCase()}` : 'LOADING…';
            ['', '2'].forEach(sfx => { const el = document.getElementById('aloftSrc' + sfx); if (el) el.textContent = srcTxt; });
            if (!have) ensureWindsGrid(false, true);       // background load (chosen model only); refreshes these rows when it lands
        }

        function showOMDetails() {
            const modal   = document.getElementById('omDetailsModal');
            const content = document.getElementById('omDetailsContent');
            if (!modal || !meteoDataCache) return;
            const d   = meteoDataCache;
            const idx = omDetailsIdx;

            const rh      = d.relative_humidity_2m?.[idx] ?? null;
            const cc      = d.cloud_cover?.[idx] ?? null;
            const cape    = d.cape?.[idx] ?? null;
            const prec    = d.precipitation?.[idx] ?? null;
            const vis     = d.visibility?.[idx] ?? null;
            const w250spd = d.windspeed_250hPa?.[idx] ?? null;
            const w250dir = d.winddirection_250hPa?.[idx] ?? null;
            const t250    = d.temperature_250hPa?.[idx] ?? null;

            const fmt = v => v != null ? v : '—';
            const visSm  = vis  != null ? (vis  / 1609.34).toFixed(1) + ' SM' : '—';
            const capeStr = cape != null ? Math.round(cape) : '—';
            const capeColor = cape == null ? 'inherit' : cape > 1000 ? 'var(--danger)' : cape > 500 ? 'var(--warn)' : 'var(--success,#32d74b)';
            const w250str = (w250dir != null && w250spd != null)
                ? `${String(Math.round(w250dir)).padStart(3,'0')}° / ${Math.round(w250spd)} kt`
                : '—';

            const row = (label, val, extra='') =>
                `<tr><td style="padding:7px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:var(--sub-text);font-size:12px;">${label}</td><td style="text-align:right;font-weight:700;font-size:13px;${extra}">${val}</td></tr>`;

            content.innerHTML = `<table style="width:100%;border-collapse:collapse;">
                ${row('Visibility (est.)', visSm)}
                ${row('Cloud Cover', cc != null ? cc + '%' : '—')}
                ${row('Rel. Humidity', rh != null ? rh + '%' : '—')}
                ${row('CAPE', capeStr + (cape != null ? ' J/kg' : ''), `color:${capeColor};`)}
                ${row('Precipitation', prec != null ? prec.toFixed(1) + ' mm/h' : '—')}
                ${row('FL340 Wind', w250str)}
                <tr><td style="padding:7px 0;color:var(--sub-text);font-size:12px;">FL340 Temp</td><td style="text-align:right;font-weight:700;font-size:13px;">${t250 != null ? Math.round(t250) + '°C' : '—'}</td></tr>
            </table>`;
            modal.style.display = 'block';
        }

        function closeOMDetails() {
            const modal = document.getElementById('omDetailsModal');
            if (modal) modal.style.display = 'none';
        }

        // WMO weather code → icon (80-82 rain showers, 85-86 snow showers, 95-99 thunderstorm)
        function meteoWxIcon(code) {
            if (code <= 1) return '☀️'; if (code <= 3) return '⛅'; if (code <= 48) return '🌫️';
            if (code <= 57) return '🌧️'; if (code <= 67) return '☔'; if (code <= 77) return '❄️';
            if (code <= 82) return '🌦️'; if (code <= 86) return '🌨️'; if (code >= 95 && code <= 99) return '⛈️'; return '☁️';
        }

        function drawMeteogram(h, canvasId = 'meteoCanvas') {
            const cvs = document.getElementById(canvasId);
            if (!cvs) return;
            const ctx = cvs.getContext('2d');
            const dpr  = window.devicePixelRatio || 1;
            const rect = cvs.getBoundingClientRect();
            // W: use CSS rendered width; H: read from CSS (aspect-ratio driven), fallback 150
            const W = rect.width  || cvs.closest('.meteogram-container')?.clientWidth
                                   || window.innerWidth - 56
                                   || 360;
            const H = Math.round(rect.height) || 150;
            cvs.width  = W * dpr; cvs.height = H * dpr;
            ctx.scale(dpr, dpr);
            const padding = { top: 40, bottom: 35, left: 15, right: 15 };
            ctx.clearRect(0, 0, W, H);
            // Figures in the theme's text colours: white wind speeds could not be seen on the white card of Light mode. The other colours can be set by a theme (--mg-…).
            const css = getComputedStyle(document.body), tone = (name, other) => css.getPropertyValue(name).trim() || other;
            const INK = tone('--text', '#fff'), SOFT = tone('--sub-text', '#aeaeb2'), TEMP = tone('--mg-temp', '#ff453a'), DEWP = tone('--mg-dewp', '#0a84ff');
            const len = meteoLen(h) || 24; const now = new Date();
            const nowIndex = meteoIndexAt(h, now.getTime());
            let minT = 100, maxT = -100;
            for (let i = 0; i < len; i++) { minT = Math.min(minT, h.temperature_2m[i], h.dewpoint_2m[i]); maxT = Math.max(maxT, h.temperature_2m[i], h.dewpoint_2m[i]); }
            const t0ms = meteoUtcMs(h, 0);
            const obsPts = (obsHistory || []).filter(o => isFinite(t0ms) && o.ms >= t0ms && o.ms <= now.getTime() && (o.temp != null || o.dewp != null));
            obsPts.forEach(o => { [o.temp, o.dewp].forEach(v => { if (typeof v === 'number') { minT = Math.min(minT, v); maxT = Math.max(maxT, v); } }); });
            minT -= 2; maxT += 2; const rangeT = maxT - minT;
            const getX = (i) => padding.left + (i / (len - 1)) * (W - padding.left - padding.right);
            const getY = (v) => H - padding.bottom - ((v - minT) / rangeT) * (H - padding.top - padding.bottom);
            const getWxIcon = meteoWxIcon;
            // Vertical grid
            ctx.strokeStyle = tone('--mg-grid', 'rgba(255,255,255,0.08)'); ctx.lineWidth = 1; ctx.beginPath();
            const lblStep = len > 26 ? 4 : 3;
            for (let i = 0; i < len; i += lblStep) { const x = getX(i); ctx.moveTo(x, padding.top); ctx.lineTo(x, H - padding.bottom); }
            ctx.stroke();
            // Fog shading
            const stepX = (W - padding.left - padding.right) / (len - 1);
            for (let i = 0; i < len - 1; i++) {
                const spread = h.temperature_2m[i] - h.dewpoint_2m[i];
                const x = getX(i);
                ctx.beginPath();
                ctx.moveTo(x, getY(h.temperature_2m[i])); ctx.lineTo(x + stepX, getY(h.temperature_2m[i+1]));
                ctx.lineTo(x + stepX, getY(h.dewpoint_2m[i+1])); ctx.lineTo(x, getY(h.dewpoint_2m[i]));
                ctx.closePath(); ctx.fillStyle = spread < 2.0 ? 'rgba(255,69,58,0.25)' : 'rgba(255,204,0,0.05)'; ctx.fill();
            }
            // NOW line — nearest entry by absolute time
            const nowX = getX(nowIndex);
            // Past hours (before NOW) slightly darker
            if (nowIndex > 0) { ctx.fillStyle = tone('--mg-past', 'rgba(0,0,0,0.28)'); ctx.fillRect(padding.left, padding.top, nowX - padding.left, H - padding.top - padding.bottom); }
            ctx.save();
            const gradient = ctx.createLinearGradient(nowX - 12, 0, nowX + 12, 0);
            gradient.addColorStop(0, 'rgba(10,132,255,0)'); gradient.addColorStop(0.5, 'rgba(10,132,255,0.20)'); gradient.addColorStop(1, 'rgba(10,132,255,0)');
            ctx.fillStyle = gradient; ctx.fillRect(nowX - 12, padding.top, 24, H - padding.top - padding.bottom);
            ctx.strokeStyle = 'rgba(10,132,255,0.7)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
            ctx.beginPath(); ctx.moveTo(nowX, padding.top); ctx.lineTo(nowX, H - padding.bottom); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(10,132,255,0.2)'; ctx.fillRect(nowX - 14, padding.top - 18, 28, 14);
            ctx.fillStyle = tone('--mg-now', '#4aa3ff'); ctx.font = '700 12px "SF Mono",monospace'; ctx.textAlign = 'center'; ctx.fillText('NOW', nowX, padding.top - 7);
            ctx.restore();
            if (!window._meteoNowInterval) {
                window._meteoNowInterval = setInterval(() => {
                    if (meteoDataCache) {
                        drawMeteogram(meteoDataCache, 'meteoCanvas');
                        drawMeteogram(meteoDataCache, 'meteoCanvas2');
                    }
                }, 60000);
            }
            // Lines
            const drawLine = (arr, color, width) => {
                ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round';
                for (let i = 0; i < len; i++) { const x = getX(i), y = getY(arr[i]); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
                ctx.stroke();
            };
            drawLine(h.dewpoint_2m, DEWP, 2); drawLine(h.temperature_2m, TEMP, 2);
            // Observed temp (red) / dew point (blue) from real METARs, at their actual times
            obsPts.forEach(o => {
                const x = padding.left + ((o.ms - t0ms) / 3600000 / (len - 1)) * (W - padding.left - padding.right);
                [[o.temp, TEMP], [o.dewp, DEWP]].forEach(([v, col]) => {
                    if (typeof v !== 'number') return;
                    ctx.beginPath(); ctx.arc(x, getY(v), 3, 0, Math.PI * 2);
                    ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
                });
            });
            // Data Points
            ctx.textAlign = 'center';
            for (let i = 0; i < len; i += lblStep) {
                const x = getX(i);
                ctx.font = '14px sans-serif'; ctx.fillStyle = '#fff';
                ctx.fillText(getWxIcon(h.weather_code ? h.weather_code[i] : 3), x, padding.top - 15);
                const windDir = h.wind_direction_10m[i];
                const windSpd = Math.round(h.wind_speed_10m[i]);
                const windGust = Math.round(h.wind_gusts_10m[i]);
                ctx.save(); ctx.translate(x, H - 25); ctx.rotate((windDir + 180) * Math.PI / 180);
                ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(-5, 5); ctx.lineTo(0, 2); ctx.lineTo(5, 5); ctx.closePath();
                ctx.fillStyle = DEWP; ctx.fill(); ctx.restore();
                ctx.font = '700 12px "SF Mono",monospace';
                let spdText = `${windSpeedNum(windSpd)}`;
                if (windGust - windSpd >= 10) {   // same threshold as the trend strips / guide: gusts 10 kt or more above the steady wind
                    spdText += `G${windSpeedNum(windGust)}`; ctx.fillStyle = tone('--mg-gust', '#ff9f0a'); } else { ctx.fillStyle = INK; }
                ctx.fillText(spdText, x, H - 10);
                ctx.fillStyle = SOFT; ctx.font = '12px sans-serif'; ctx.fillText(_meteoZLabel(h.time && h.time[i], i), x, H);
            }
        }

        // ================================================================
        // 16a. METAR TREND ANALYSIS
        // ================================================================
        function drawMeteogram2(h) {
            drawMeteogram(h, 'meteoCanvas2');
        }

        // ================================================================
        // 16b. TREND STRIPS (model flight category vs TAF, wind vs minimums, cloud layers)
        // ================================================================
        const _CAT_RANK = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 };
        const _CAT_COLOR = { VFR: '#32d74b', MVFR: '#0a84ff', IFR: '#ff453a', LIFR: '#bf5af2' };

        function _catFrom(ceilFt, visSM) {
            let r = 0;
            if (ceilFt != null) r = Math.max(r, ceilFt < 500 ? 3 : ceilFt < 1000 ? 2 : ceilFt <= 3000 ? 1 : 0);
            if (visSM != null) r = Math.max(r, visSM < 1 ? 3 : visSM < 3 ? 2 : visSM <= 5 ? 1 : 0);
            return ['VFR', 'MVFR', 'IFR', 'LIFR'][r];
        }

        // Estimated ceiling AGL (ft) from Open-Meteo cloud cover; null = no ceiling / no data.
        function modelCeilingFt(h, i) {
            if (!h) return null;
            const num = k => (h[k] && typeof h[k][i] === 'number' && isFinite(h[k][i])) ? h[k][i] : null;
            const low = num('cloud_cover_low'), mid = num('cloud_cover_mid');
            if (low != null && low >= 50) {
                const t = num('temperature_2m'), td = num('dewpoint_2m');
                if (t == null || td == null) return null;
                return Math.min(6500, Math.max(100, Math.round(Math.max(0, t - td) * 400)));
            }
            if (mid != null && mid >= 50) return 6500;
            return null;
        }

        function modelFlightCategory(h, i) {
            if (!h || !h.visibility || typeof h.visibility[i] !== 'number' || !isFinite(h.visibility[i])) return null;
            return _catFrom(modelCeilingFt(h, i), h.visibility[i] / 1609.34);
        }

        // Flight category of the TAF base state (initial/FROM/BECMG) in effect at `date`; TEMPO/PROB ignored.
        function tafCategoryAt(tafData, units, date) {
            const t = date instanceof Date ? date.getTime() : new Date(date).getTime();
            if (!Array.isArray(tafData) || !isFinite(t)) return null;
            const unit = units && units.visibility ? units.visibility : units;
            const periods = tafData.filter(p => p && p.start_time && p.end_time && p.start_time.dt && p.end_time.dt)
                .map(p => ({ p, s: new Date(p.start_time.dt).getTime(), e: new Date(p.end_time.dt).getTime(), ty: String(p.type || 'FROM').toUpperCase() }))
                .filter(x => isFinite(x.s) && isFinite(x.e))
                .sort((a, b) => a.s - b.s);
            if (!periods.length) return null;
            const validStart = Math.min(...periods.map(x => x.s)), validEnd = Math.max(...periods.map(x => x.e));
            let st = { vis: null, ceil: null }, hit = null;
            periods.forEach(x => {
                if (/^(TEMPO|INTER|PROB)/.test(x.ty)) return;
                const p = x.p;
                const vis = (p.visibility && p.visibility.value != null) ? visToSM(p.visibility.value, typeof unit === 'string' ? unit : undefined) : null;
                const cl = Array.isArray(p.clouds) ? p.clouds : [];
                let ceil = null;
                if (cl.length) {
                    const lay = cl.find(c => ['BKN', 'OVC', 'VV'].includes(c.type) && c.altitude != null);
                    ceil = lay ? lay.altitude * 100 : 9999;
                } else if ((x.ty === 'FROM' || x.ty === '') && vis != null) ceil = 9999;
                st = { vis: vis != null ? vis : st.vis, ceil: ceil != null ? ceil : st.ceil };
                if (x.s <= t) hit = st;      // a base state holds until the next base period starts (BECMG / FM alike)
            });
            if (!hit || t < validStart || t >= validEnd) return null;
            return _catFrom(hit.ceil, hit.vis);
        }

        // Base state at `date` plus the worst TEMPO/INTER/PROB group active then (same inheritance as the
        // Go/No-Go timeline). null = the TAF does not cover that time.
        // Returns {cat, vis (SM), ceil (ft|null), temp: {cat, type, vis, ceil}|null}
        function tafStateAt(tafData, units, date) {
            const t = date instanceof Date ? date.getTime() : new Date(date).getTime();
            if (!Array.isArray(tafData) || !isFinite(t)) return null;
            const unit = units && units.visibility ? units.visibility : (typeof units === 'string' ? units : undefined);
            const wUnit = units && typeof units === 'object' ? units.wind_speed : undefined;
            const periods = tafData.filter(p => p && p.start_time && p.end_time && p.start_time.dt && p.end_time.dt)
                .map(p => ({ p, s: new Date(p.start_time.dt).getTime(), e: new Date(p.end_time.dt).getTime(), ty: String(p.type || 'FROM').toUpperCase() }))
                .filter(x => isFinite(x.s) && isFinite(x.e))
                .sort((a, b) => a.s - b.s);
            let cur = { wind: null, vis: null, ceil: null }, hit = null;
            const temps = [];
            if (!periods.length) return null;
            const validStart = Math.min(...periods.map(x => x.s)), validEnd = Math.max(...periods.map(x => x.e));
            periods.forEach(x => {
                if (/^(TEMPO|INTER|PROB)/.test(x.ty)) { temps.push(x); return; }
                cur = _tafMerge(cur, _tafOwn(x.p, x.ty === 'FROM' || x.ty === '', unit, wUnit));
                if (x.s <= t) hit = cur;     // holds until the next base period starts (BECMG / FM alike)
            });
            if (!hit || t < validStart || t >= validEnd) return null;
            const cat = _catFrom(hit.ceil, hit.vis);
            let temp = null;
            temps.forEach(x => {
                if (!(x.s <= t && t < x.e)) return;
                const st = _tafMerge(hit, _tafOwn(x.p, false, unit, wUnit));
                const c = _catFrom(st.ceil, st.vis);
                if (_CAT_RANK[c] > _CAT_RANK[cat] && (!temp || _CAT_RANK[c] > _CAT_RANK[temp.cat])) {
                    temp = { cat: c, type: x.ty, vis: st.vis, ceil: st.ceil, wind: st.wind };
                }
            });
            return { cat, vis: hit.vis, ceil: hit.ceil, wind: hit.wind, temp };
        }

        /** TAF wind at one instant, reusing _tafOwn/_tafMerge (same inheritance as tafStateAt).
         *  Returns null outside the TAF validity; else { base:{dir,spd,gust}|null, baseType, temps:[{type,prob,s,e,wind}], validEnd } (a TEMPO/PROB that states no wind has wind null).
         *  dir: degrees TRUE | null (VRB / not stated). temps = every TEMPO/INTER/PROB group overlapping t. */
        function tafWindAt(tafData, units, date) {
            const t = date instanceof Date ? date.getTime() : new Date(date).getTime();
            if (!Array.isArray(tafData) || !isFinite(t)) return null;
            const unit = units && units.visibility ? units.visibility : undefined;
            const wUnit = units && typeof units === 'object' ? units.wind_speed : undefined;
            const periods = tafData.filter(p => p && p.start_time && p.end_time && p.start_time.dt && p.end_time.dt)
                .map(p => ({ p, s: new Date(p.start_time.dt).getTime(), e: new Date(p.end_time.dt).getTime(), ty: String(p.type || 'FROM').toUpperCase() }))
                .filter(x => isFinite(x.s) && isFinite(x.e)).sort((a, b) => a.s - b.s);
            if (!periods.length) return null;
            const validStart = Math.min(...periods.map(x => x.s)), validEnd = Math.max(...periods.map(x => x.e));
            if (t < validStart || t >= validEnd) return null;
            let cur = { wind: null, vis: null, ceil: null }, hit = null, hitTy = '';
            const tmp = [];
            periods.forEach(x => {
                if (/^(TEMPO|INTER|PROB)/.test(x.ty)) { tmp.push(x); return; }
                cur = _tafMerge(cur, _tafOwn(x.p, x.ty === 'FROM' || x.ty === '', unit, wUnit));
                if (x.s <= t) { hit = cur; hitTy = x.ty; }
            });
            if (!hit) return null;
            const temps = tmp.filter(x => x.s <= t && t < x.e).map(x => {
                const pr = x.p.probability && typeof x.p.probability === 'object' ? x.p.probability.value : x.p.probability;
                const w = _tafOwn(x.p, false, unit, wUnit).wind || null;   // 5.49.1: no wind stated → none (was the base wind: notes and dashed arrows for weather-only TEMPOs)
                return { type: x.ty, prob: pr != null && isFinite(Number(pr)) ? Number(pr) : null, s: x.s, e: x.e, wind: w };
            });
            return { base: hit.wind, baseType: hitTy, temps, validEnd, validStart };
        }

        // ── Likely runway (5.32.0) — situational awareness on the METAR runway wind card ───────────────
        // Now: D-ATIS runways for US airports when available; else from the METAR wind: the direction with the
        // most headwind, except that the admin's preferred (AIP) runway is kept while its tailwind is ≤ 5 kt and
        // its crosswind ≤ 15 kt (gusts included). Calm / light variable wind: the preferred runway, else the one
        // most used in the last 7 days of METAR winds, else none. Next 24 h: the same rule on each TAF hour.
        // Parallel runways count as one direction (27L/27R → 27).
        const RWY_CALM_KT = 3, RWY_VRB_KT = 6, RWY_PREF_TAIL = 5, RWY_PREF_XW = 15, RWY_CHANGE_MIN_H = 2;
        let _prefRunwaysAdmin = (() => { try { const m = JSON.parse(localStorage.getItem('efb_pref_runways_admin') || '{}'); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; } })();
        const _rwy7d = {};      // icao → { counts: {key: n}, total, top, pct } | 'loading' | 'none'
        const _rwyAtis = {};    // icao → { letter, arr: [], dep: [] } | 'loading' | 'none'

        function applyPrefRunways(map) {
            if (!map || typeof map !== 'object' || Array.isArray(map)) return;
            _prefRunwaysAdmin = map;
            try { localStorage.setItem('efb_pref_runways_admin', JSON.stringify(map)); } catch (e) { /* storage full / private */ }
            try { renderLikelyRunway(); } catch (e) {}
            try { if (typeof _dashRefreshRwyLines === 'function') _dashRefreshRwyLines(); } catch (e) {}   // 5.47.0: Dashboard runway lines
        }

        function _rwyPref(icao) {
            const p = _prefRunwaysAdmin && _prefRunwaysAdmin[String(icao || '').toUpperCase()];
            return p && typeof p.rwy === 'string' ? p : null;
        }

        // Runway directions at the station: [{ key: '27', idents: ['27L', '27R'], hdg: magnetic }]
        function rwyGroups(sd) {
            const s = sd || (typeof stationData !== 'undefined' ? stationData : null);
            if (!s || !Array.isArray(s.runways)) return [];
            const g = new Map();
            s.runways.forEach(r => [r && r.ident1, r && r.ident2].forEach(id => {
                const m = /^(\d{1,2})([LRC]?)$/.exec(String(id == null ? '' : id).trim().toUpperCase());
                if (!m || +m[1] < 1 || +m[1] > 36) return;
                const key = m[1].padStart(2, '0');
                if (!g.has(key)) g.set(key, { key, idents: [], hdg: runwayHeadingFor(id).magnetic });
                const it = g.get(key);
                if (!it.idents.includes(key + m[2])) it.idents.push(key + m[2]);
            }));
            return [...g.values()].map(x => Object.assign(x, { idents: x.idents.sort() }));
        }

        function _rwyComp(hdg, dirMag, spd) {
            const d = (dirMag - hdg) * Math.PI / 180;
            return { hw: Math.cos(d) * spd, xw: Math.abs(Math.sin(d) * spd) };
        }

        /**
         * wind {dir: degrees true | 'VRB' | null, spd, gust} (kt); groups from rwyGroups; pref {rwy}|null; magVar (deg, E+)
         * → { group, hw, xw, source: 'wind'|'pref' } | { calm: true, group|null, source: 'pref'|null } | { vrb: true } | null
         */
        function rwyPick(wind, groups, pref, magVar) {
            if (!wind || !Array.isArray(groups) || !groups.length) return null;
            const spd = +wind.spd || 0, gust = +wind.gust || 0;
            const prefKey = pref && pref.rwy ? String(pref.rwy).replace(/[LRC]$/, '').padStart(2, '0') : null;
            const prefG = prefKey ? groups.find(g => g.key === prefKey) || null : null;
            const isVrb = wind.dir === 'VRB';
            if (wind.dir == null && spd >= RWY_CALM_KT) return { vrb: true };   // direction not reported: no wind-based choice
            if (wind.dir == null || spd < RWY_CALM_KT || (isVrb && Math.max(spd, gust) < RWY_VRB_KT)) return { calm: true, group: prefG, source: prefG ? 'pref' : null };
            if (isVrb || typeof wind.dir !== 'number' || !isFinite(wind.dir)) return { vrb: true };
            const dirMag = wind.dir - (+magVar || 0);
            const scored = groups.map(g => Object.assign({ group: g }, _rwyComp(g.hdg, dirMag, spd)));
            if (prefG) {
                const pk = _rwyComp(prefG.hdg, dirMag, Math.max(spd, gust));
                if (pk.hw >= -RWY_PREF_TAIL && pk.xw <= RWY_PREF_XW) return Object.assign(scored.find(x => x.group === prefG), { source: 'pref' });
            }
            return Object.assign(scored.reduce((a, b) => b.hw > a.hw ? b : a), { source: 'wind' });
        }

        // Most-used direction over [epoch ms, dir, spd] rows (wind-based pick, calm hours left out).
        function rwyMostUsed(winds, groups, magVar) {
            const counts = {};
            let total = 0;
            (Array.isArray(winds) ? winds : []).forEach(w => {
                const p = rwyPick({ dir: w[1], spd: w[2], gust: 0 }, groups, null, magVar);
                if (!p || !p.group) return;
                counts[p.group.key] = (counts[p.group.key] || 0) + 1;
                total++;
            });
            if (total < 12) return null;
            const top = Object.keys(counts).reduce((a, b) => counts[b] > counts[a] ? b : a);
            return { counts, total, top, pct: Math.round(counts[top] / total * 100) };
        }

        // Runways a D-ATIS text names for landing / departure. Sentences about closures, taxiways or NOTAMs are skipped.
        function atisRunways(text) {
            const arr = [], dep = [];
            const add = (list, id) => { if (!list.includes(id)) list.push(id); };
            String(text || '').toUpperCase().replace(/\s+/g, ' ').split(/\.\s+|\.$/).forEach(sent => {
                if (/\b(CLSD|CLOSED|NOTAMS?|TWY|TWYS|TAXIWAY|WIP|CONST|BRAKING|RCR)\b/.test(sent)) return;
                const isDep = /\b(DEPG|DEPTG|DEPARTING|DEPARTURES?|DEP|DEPS|TKOF|TAKEOFF)\b/.test(sent);
                const isArr = /\b(LDG|LNDG|LANDING|ARR|ARRIVALS?|ARRG|APCH|APCHS|APPROACH|APPROACHES|IN USE|EXPECT)\b/.test(sent);
                if (!isDep && !isArr) return;
                for (const m of sent.matchAll(/\bR(?:WY|Y|WYS)\.? ?((?:(?:[12]\d|3[0-6]|0?[1-9])[LRC]?(?:\s*(?:,|AND|&|\/|OR)\s*(?:RWY\s*)?)?)+)/g)) {
                    (m[1].match(/(?:[12]\d|3[0-6]|0?[1-9])[LRC]?/g) || []).forEach(raw => {
                        const id = raw.replace(/^(\d)(?!\d)/, '0$1');
                        if (isDep && !isArr) add(dep, id); else if (isArr && !isDep) add(arr, id); else { add(arr, id); add(dep, id); }
                    });
                }
            });
            return { arr, dep };
        }

        function _rwyIsUS(icao) { return /^(K[A-Z0-9]{3}|P[AHG][A-Z0-9]{2})$/.test(String(icao || '').toUpperCase()); }

        async function _rwyLoadAtis(icao) {
            if (_rwyAtis[icao]) return;
            _rwyAtis[icao] = 'loading';
            try {
                const d = await secureFetch('/api/atis?station=' + encodeURIComponent(icao));
                const items = [d && d.single, d && d.arrival, d && d.departure].filter(x => x && x.text);
                const out = { letter: null, arr: [], dep: [] };
                items.forEach(it => {
                    const r = atisRunways(it.text);
                    if (!out.letter && it.letter) out.letter = it.letter;
                    r.arr.forEach(x => { if (!out.arr.includes(x)) out.arr.push(x); });
                    r.dep.forEach(x => { if (!out.dep.includes(x)) out.dep.push(x); });
                });
                _rwyAtis[icao] = (out.arr.length || out.dep.length) ? out : 'none';
            } catch (e) { _rwyAtis[icao] = 'none'; }
            renderLikelyRunway();
        }

        async function _rwyLoad7d(icao) {
            if (_rwy7d[icao]) return;
            _rwy7d[icao] = 'loading';
            try {
                const d = await secureFetch('/api/obs-history?span=7d&icao=' + encodeURIComponent(icao));
                const groups = rwyGroups();
                const mu = d && Array.isArray(d.winds) ? rwyMostUsed(d.winds, groups, getMagVar().value) : null;
                _rwy7d[icao] = mu || 'none';
            } catch (e) { _rwy7d[icao] = 'none'; }
            renderLikelyRunway();
        }

        // Calm result → the direction to show (preferred, else 7-day most used), with the reason.
        function _rwyCalmChoice(icao, p, groups) {
            if (p.group) return { group: p.group, why: 'calm wind · preferred runway (AIP, set by admin)' };
            const mu = _rwy7d[icao];
            if (mu && typeof mu === 'object') {
                const g = groups.find(x => x.key === mu.top);
                if (g) return { group: g, why: `calm wind · most used in the last 7 days (${mu.pct}% of windy hours)` };
            }
            return { group: null, why: mu === 'loading' ? 'calm wind · checking the last 7 days…' : 'calm wind · no clear preference' };
        }

        function _rwyLabel(g) { return g ? 'RWY ' + g.idents.join('/') : '—'; }

        function renderLikelyRunway() {
            const esc = v => escHtml(String(v == null ? '' : v));
            const els = ['likelyRwy', 'likelyRwy2'].map(id => document.getElementById(id)).filter(Boolean);
            if (!els.length) return;
            const sd = typeof stationData !== 'undefined' ? stationData : null;
            const icao = sd && sd.icao ? String(sd.icao).toUpperCase() : '';
            const groups = rwyGroups(sd);
            if (!icao || !groups.length || typeof currentWind === 'undefined' || !currentWind) { els.forEach(el => { el.hidden = true; el.innerHTML = ''; }); return; }
            const mv = getMagVar().value, pref = _rwyPref(icao);
            const r1 = n => Math.round(n);

            // Now (METAR)
            const now = rwyPick({ dir: currentWind.dir, spd: currentWind.spd, gust: currentWind.gust }, groups, pref, mv);
            let nowG = null, why = '';
            let needs7d = false;
            if (now && now.calm) { const c = _rwyCalmChoice(icao, now, groups); nowG = c.group; why = c.why; needs7d = !now.group; }
            else if (now && now.vrb) why = currentWind.dir === 'VRB' ? 'variable wind · no wind-based choice' : 'wind direction not reported · no wind-based choice';
            else if (now) {
                nowG = now.group;
                const tw = now.hw < -0.5 ? `tailwind ${r1(-now.hw)} kt` : `headwind ${r1(now.hw)} kt`;
                why = `${tw} · crosswind ${r1(now.xw)} kt${now.source === 'pref' ? ' · preferred runway (AIP, set by admin)' : ''}`;
            }

            if (nowG && now && !now.calm && !now.vrb && !getMagVar().known) why += ' · MAG VAR unknown — true wind used';
            // Next 24 h (TAF): one pick per hour from the top of the current hour
            const HOUR = 3600000, t0 = Math.floor(Date.now() / HOUR) * HOUR;
            const hasTaf = typeof tafDataCache !== 'undefined' && Array.isArray(tafDataCache) && tafDataCache.length;
            const hours = [];
            if (hasTaf) {
                for (let i = 0; i < 24; i++) {
                    const t = t0 + i * HOUR;
                    const st = tafStateAt(tafDataCache, typeof tafUnitsCache !== 'undefined' ? tafUnitsCache : null, new Date(t));
                    if (!st || !st.wind) { hours.push({ t, key: null, nodata: true }); continue; }
                    const w = { dir: typeof st.wind.dir === 'number' ? st.wind.dir : (st.wind.spd > 0 ? 'VRB' : null), spd: st.wind.spd, gust: st.wind.gust };
                    const p = rwyPick(w, groups, pref, mv);
                    let g = null, calm = false;
                    if (p && p.calm) { calm = true; if (!p.group) needs7d = true; g = _rwyCalmChoice(icao, p, groups).group; }
                    else if (p && p.group) g = p.group;
                    hours.push({ t, key: g ? g.key : null, group: g, calm, wind: w, pref: !!(p && p.source === 'pref') });
                }
            }
            if (needs7d && !_rwy7d[icao]) _rwyLoad7d(icao);
            if (_rwyIsUS(icao) && !_rwyAtis[icao]) _rwyLoadAtis(icao);

            // Change flag: the first hour where a different direction holds ≥ 2 h and the current one has > 5 kt tailwind.
            let change = null;
            const base = nowG ? nowG.key : (hours[0] && hours[0].key);
            const baseG = groups.find(g => g.key === base);
            for (let i = 1; base && baseG && i < hours.length && !change; i++) {
                const h = hours[i];
                if (!h.key || h.key === base || h.calm) continue;
                let hold = true;
                for (let j = 1; j < RWY_CHANGE_MIN_H; j++) { if (!hours[i + j] || hours[i + j].key !== h.key) hold = false; }
                if (!hold || typeof h.wind.dir !== 'number') continue;
                const c = _rwyComp(baseG.hdg, h.wind.dir - mv, h.wind.spd);
                if (c.hw < -RWY_PREF_TAIL) change = h;
            }

            // No change flagged, but the bar shows another direction: say what the wind does there and how much it matters
            // (5.68.0; it said "no change expected" under a bar that changed colour).
            let say = 'No runway change expected in the TAF (next 24 h)';
            const oi = change ? -1 : hours.findIndex(h => h.key && h.key !== base), o = hours[oi];
            if (o) {
                let n = 0, tail = 0, cross = 0;
                for (let j = oi; j < hours.length && hours[j].key === o.key && hours[j].calm === o.calm; j++, n++) {
                    if (!baseG || o.calm || typeof hours[j].wind.dir !== 'number') continue;
                    const c = _rwyComp(baseG.hdg, hours[j].wind.dir - mv, pref ? Math.max(hours[j].wind.spd, hours[j].wind.gust || 0) : hours[j].wind.spd);   // gusts count for a preferred runway, as in rwyPick
                    tail = Math.max(tail, -c.hw); cross = Math.max(cross, c.xw);
                }
                const when = oi === 0 ? 'now' : (n < RWY_CHANGE_MIN_H ? 'around ' : 'from ') + fmtHM(o.t), to = _rwyLabel(o.group), on = _rwyLabel(baseG);
                if (o.calm) say = `Light or calm wind ${when} in the TAF: ${to} more likely (${o.pref ? 'preferred runway' : 'most used in the last 7 days'})`;
                else if (!baseG) say = `The TAF wind favours ${to} ${when}`;
                else if (o.pref) say = `${to} more likely ${when}: preferred runway, wind within its limits`;
                else if (pref && tail <= RWY_PREF_TAIL && cross > RWY_PREF_XW) say = `${to} more likely ${when}: ${r1(cross)} kt crosswind on ${on}`;
                else say = `The TAF wind ${tail <= RWY_PREF_TAIL ? 'only slightly ' : ''}favours ${to} ${when} (${tail < 0.5 ? 'no' : 'at most ' + r1(tail) + ' kt'} tailwind on ${on})`;
            }

            const fmtH = t => fmtHH(t);
            const keys = [...new Set(hours.map(h => h.key).filter(Boolean))];
            const colorOf = k => k === base ? 'lr-c0' : 'lr-c' + (1 + (keys.filter(x => x !== base).indexOf(k) % 3));
            const atis = _rwyAtis[icao] && typeof _rwyAtis[icao] === 'object' ? _rwyAtis[icao] : null;
            const atisHtml = atis ? `<div class="lr-atis">📻 In use (ATIS${atis.letter ? ' ' + esc(atis.letter) : ''}): ${atis.arr.length ? 'LDG ' + atis.arr.map(esc).join(' ') : ''}${atis.arr.length && atis.dep.length ? ' · ' : ''}${atis.dep.length ? 'DEP ' + atis.dep.map(esc).join(' ') : ''}</div>` : '';
            const strip = hours.length ? `<div class="lr-strip" role="img" aria-label="Likely runway, next 24 hours (hours ${tzSuffix().trim()})">${hours.map((h, i) => {
                const first = h.key && (i === 0 || h.key !== hours[i - 1].key), wide = first && hours[i + 1] && hours[i + 1].key === h.key;
                const lbl = first ? `<span class="lr-n${wide ? ' lr-n2' : ''}">${h.key}</span>` : '';
                const tip = h.nodata ? 'no TAF' : (h.group ? _rwyLabel(h.group) : (h.calm ? 'calm, no preference' : 'variable')) + (h.wind ? ` · ${h.wind.dir === 'VRB' ? 'VRB' : h.wind.dir != null ? String(h.wind.dir).padStart(3, '0') + '°' : ''} ${r1(h.wind.spd)}${h.wind.gust ? 'G' + r1(h.wind.gust) : ''} kt` : '');
                return `<div class="lr-h ${h.key ? colorOf(h.key) : 'lr-none'}${h.calm ? ' lr-calm' : ''}" title="${fmtHM(h.t)} ${esc(tip)}"><b>${lbl}</b><i>${i % 3 === 0 ? fmtH(h.t) : ''}</i></div>`;
            }).join('')}</div>` : '';
            const chg = change ? `<div class="lr-chg">⚠️ Runway change likely around ${fmtHM(change.t)} → ${esc(_rwyLabel(change.group))} (TAF ${String(change.wind.dir).padStart(3, '0')}° ${r1(change.wind.spd)} kt)</div>`
                      : (hours.length ? `<div class="lr-ok">${esc(say)}</div>` : '');
            const html = `<div class="lr-head"><span class="lr-lbl">Likely runway</span> <b class="lr-rwy">${esc(_rwyLabel(nowG))}</b></div>
                <div class="lr-why">${esc(why)}</div>${atisHtml}${strip}${chg}
                <div class="lr-note">Situational awareness only — ATC / ATIS assigns the runway.</div>`;
            els.forEach(el => { el.innerHTML = html; el.hidden = false; });
        }

        // Wind-only evaluation of hour i against personal minimums.
        function trendWindAt(h, i, mins, rwyIdent) {
            const num = k => (h && h[k] && typeof h[k][i] === 'number' && isFinite(h[k][i])) ? h[k][i] : null;
            const steady = num('wind_speed_10m') || 0;
            const g = num('wind_gusts_10m');
            // Models always output a gust value, even in light wind. Count it only the
            // way a METAR would report it (peaks >= 10 kt above the mean wind), so the
            // gust-factor limit isn't tripped by model noise every hour.
            const gust = g != null && g - steady >= 10 ? g : 0;
            const dirTrue = num('wind_direction_10m');
            const cond = { ceilFt: 99999, visSM: 99, steady, gust, dirTrue };
            const dummy = { minCeil: 0, minVis: 0, maxSteady: 9999, maxPeak: 9999, maxGust: 9999, maxXW: 9999 };
            const ev = evaluateAgainstMins(cond, mins || dummy, rwyIdent);
            return { steady, gust, dirTrue, xw: ev.xw, violations: mins ? ev.violations : [] };
        }

        let _trendSel = null;

        function trendStripTap(i) { _trendSel = (_trendSel === i) ? null : i; try { renderTrendStrips(); } catch (e) {} }

        function _trendHourDate(h, i) {
            const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec((h.time && h.time[i]) || '');
            if (!m) return null;
            return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - Math.round(stationOffsetSec) * 1000);
        }

        // Compare the model's category for the current hour with the real METAR.
        // Returns {model, metar, offBy} (offBy = category levels apart, 0 if unknown).
        function modelVsMetarCheck(h, metar) {
            const out = { model: null, metar: null, offBy: 0 };
            const mc = metar && metar.flight_rules;
            if (!h || !h.time || _CAT_RANK[mc] == null) return out;   // 5.68.0: "!rank" also skipped VFR (rank 0), so a VFR METAR never got the note
            let idx = -1, best = Infinity;
            for (let i = 0; i < h.time.length; i++) {
                const d = _trendHourDate(h, i);
                if (!d) continue;
                const diff = Math.abs(d.getTime() + 1800000 - Date.now());
                if (diff < best) { best = diff; idx = i; }
            }
            const cat = idx >= 0 ? modelFlightCategory(h, idx) : null;
            if (!cat || best > 5400000) return out;
            return { model: cat, metar: mc, offBy: Math.abs(_CAT_RANK[cat] - _CAT_RANK[mc]) };
        }

        // ── New model fields ──────────────────────────────────────────────
        function _mnum(h, k, i) { return (h && h[k] && typeof h[k][i] === 'number' && isFinite(h[k][i])) ? h[k][i] : null; }

        // Thunderstorm risk from CAPE (J/kg) + lifted index.
        function stormRiskAt(h, i) {
            const cape = _mnum(h, 'cape', i), li = _mnum(h, 'lifted_index', i);
            if (cape != null && li != null && cape >= 1000 && li <= -2) return 'HIGH';
            if ((cape != null && cape >= 500) || (li != null && li <= 0)) return 'MOD';
            return null;
        }

        // Freezing level in ft AMSL (Open-Meteo gives metres AMSL).
        function freezingLevelFt(h, i) {
            const m = _mnum(h, 'freezing_level_height', i);
            return m == null ? null : Math.round(m * 3.28084);
        }

        // Pressure altitude, standard-atmosphere formula (same as the E6B, calcE6B): the altitude the field is at when the altimeter is set to 1013.25.
        function pressureAltitudeFt(elevFt, qnhHpa) {
            return (elevFt || 0) + 145366.45 * (1 - Math.pow(qnhHpa / 1013.25, 0.190284));
        }

        // Density altitude, same convention as the E6B (calcE6B).
        function densityAltitudeFt(tempC, qnhHpa, elevFt) {
            const pa = pressureAltitudeFt(elevFt, qnhHpa);
            return pa + 120 * (tempC - (15 - 2 * pa / 1000));
        }

        function _stationElevFt() {
            const e = (typeof stationData !== 'undefined' && stationData) ? Number(stationData.elevation_ft) : NaN;
            return isFinite(e) ? e : 0;
        }

        // Latest real observation inside the hour centred on entry i (null for future hours).
        function obsForHour(h, i) {
            if (!obsHistory || !obsHistory.length) return null;
            const t = meteoUtcMs(h, i);
            if (!isFinite(t)) return null;
            let hit = null;
            for (const o of obsHistory) {
                if (o.ms >= t - 1800000 && o.ms < t + 1800000 && o.ms <= Date.now()) hit = o;
            }
            return hit;
        }

        // QNH change in the chosen pressure unit, e.g. "+1.2 hPa" / "-0.04 inHg".
        function _dQnhStr(dHpa) {
            const inhg = getPressUnit() === 'inhg';
            const v = inhg ? (dHpa * 0.02953).toFixed(2) : dHpa.toFixed(1);
            return (dHpa >= 0 ? '+' : '') + v + (inhg ? ' inHg' : ' hPa');
        }

        function renderTrendStrips() {
            const h = meteoDataCache;
            const targets = ['trendStrips', 'trendStrips2'].map(id => document.getElementById(id)).filter(Boolean);
            if (!targets.length) return;
            if (!h || !h.time || !h.time.length) { targets.forEach(t => { t.innerHTML = ''; }); try { renderTrendCompare(); } catch (e) {} return; }
            const N = h.time.length;
            const nowIdx = meteoIndexAt(h, Date.now());
            const elev = _stationElevFt();
            const mins = (typeof activeMinsProfile !== 'undefined') ? activeMinsProfile : null;
            const rwy = document.getElementById('rwySelect')?.value || '';
            const units = (typeof tafUnitsCache !== 'undefined') ? tafUnitsCache : null;
            const taf = (typeof tafDataCache !== 'undefined') ? tafDataCache : null;
            const lbl = 'font-size:12px;font-weight:700;letter-spacing:0.6px;color:var(--sub-text);text-transform:uppercase;margin:6px 0 2px;';
            // Same x-geometry as drawMeteogram (points at 15px + i*(W-30)/(N-1)): cell i is centred on point i.
            const rowCss = `display:grid;grid-template-columns:repeat(${N},minmax(0,1fr));margin:0 calc(15px - (100% - 30px)/${2 * (N - 1)});`;
            const past = i => i < nowIdx ? 'filter:brightness(0.62);' : '';
            const cellBase = i => `onclick="trendStripTap(${i})" style="cursor:pointer;min-width:0;overflow:hidden;box-shadow:inset -1px 0 0 rgba(0,0,0,0.35);${past(i)}`;
            // Text rows use a gradient overlay instead of filter (a filter would clip the sideways-spilling values).
            const cellTxt = i => cellBase(i).replace(past(i), '');
            const pastImg = i => i < nowIdx ? 'background-image:linear-gradient(rgba(0,0,0,0.38),rgba(0,0,0,0.38));' : '';
            const sel = i => _trendSel === i ? 'outline:2px solid #fff;outline-offset:-2px;' : '';
            // Values wider than a cell are printed on every Nth cell only (same step as the chart labels) and may spill sideways.
            const lblStep = N > 26 ? 4 : 3;
            // halo: the cell's own colour around the figures, so they can still be read over a neighbour of another colour (5.68.0)
            const spill = (txt, color, halo) => txt ? `<span class="tr-lbl" style="position:absolute;left:50%;top:0;transform:translateX(-50%);z-index:1;white-space:nowrap;font-size:12px;font-weight:700;line-height:16px;color:${color};${halo ? `--halo:${halo};` : ''}">${txt}</span>` : '';
            const haloOf = (bg, i) => /^#[23][ac]/.test(bg) ? 'var(--card-bg)' : `rgb(${[1, 3, 5].map(k => Math.round(parseInt(bg.slice(k, k + 2), 16) * (i < nowIdx ? 0.62 : 1))).join()})`;   // grey cell: the theme's card colour; past hours are darker
            let obsR = '', cats = '', tafs = '', winds = '', gusts = '', clouds = '', rain = '', frz = '', qnh = '';
            const gustLbl = []; let anyGust = false;
            const hasObs = !!(obsHistory && obsHistory.length);
            const check = modelVsMetarCheck(h, (typeof lastMetarObj !== 'undefined') ? lastMetarObj : null);
            const dim = check.offBy >= 2 ? '59' : '';   // the model is off: its colours at 35 %, the ⚠ signs stay readable
            for (let i = 0; i < N; i++) {
                if (hasObs) {
                    const o = obsForHour(h, i);
                    const oc = o && _CAT_RANK[o.cat] != null ? o.cat : null;
                    obsR += `<div ${cellBase(i)}height:10px;background:${oc ? _CAT_COLOR[oc] : (o ? '#636366' : 'transparent')};${sel(i)}"></div>`;
                }
                const cat = modelFlightCategory(h, i);
                const when = _trendHourDate(h, i);
                const tc = when ? tafCategoryAt(taf, units, new Date(when.getTime() + 1800000)) : null;
                const worse = cat && tc && _CAT_RANK[cat] > _CAT_RANK[tc];
                cats += `<div ${cellBase(i)}height:16px;background:${cat ? _CAT_COLOR[cat] + dim : '#3a3a3c'};${sel(i)}font-size:min(12px,3.34vw);line-height:16px;text-align:center;color:${dim ? 'var(--text)' : '#000'};">${worse ? '⚠' : ''}</div>`;
                tafs += `<div ${cellBase(i)}height:6px;background:${tc ? _CAT_COLOR[tc] : '#3a3a3c'};opacity:${tc ? 0.85 : 0.5};"></div>`;
                const w = trendWindAt(h, i, mins, rwy);
                let bg = '#3a3a3c', fg = '#ddd';
                if (mins) {
                    const peak = Math.max(w.steady, w.gust);
                    const near = w.steady > mins.maxSteady - 3 || peak > mins.maxPeak - 3 || (w.gust > 0 && w.gust - w.steady > mins.maxGust - 3) || (rwy && w.xw > mins.maxXW - 3);
                    if (w.violations.length) { bg = '#ff453a'; fg = '#fff'; }
                    else if (near) { bg = '#ff9f0a'; fg = '#000'; }
                    else { bg = '#32d74b'; fg = '#000'; }
                }
                // Wind row = steady wind; colour = the minimums check (steady, gust, crosswind). Number on every 2nd hour
                // so two-digit values never touch (colour still shows every hour).
                winds += `<div ${cellTxt(i)}height:16px;position:relative;overflow:visible;background:${bg};${pastImg(i)}${sel(i)}">${i % 2 === 0 ? spill(windSpeedNum(w.steady), fg, haloOf(bg, i)) : ''}</div>`;
                // Gust row: only hours with a gust are tinted, the number sits on the gusting hour itself
                // (skipped when the hour before already shows one, so numbers never touch).
                const gl = w.gust > 0 && !gustLbl[i - 1];
                gustLbl[i] = gl; if (w.gust > 0) anyGust = true;
                gusts += `<div ${cellTxt(i)}height:16px;position:relative;overflow:visible;background:${w.gust > 0 ? 'rgba(255,159,10,0.28)' : 'transparent'};${pastImg(i)}${sel(i)}">${gl ? spill(windSpeedNum(w.gust), '#ffd60a') : ''}</div>`;
                const bar = k => { const v = h[k] && typeof h[k][i] === 'number' ? Math.max(0, Math.min(100, h[k][i])) : 0; return `<div style="height:4px;margin:1px 0;background:#cfd8e3;opacity:${(v / 100).toFixed(2)};"></div>`; };
                clouds += `<div ${cellBase(i)}padding:1px 0;${sel(i)}">${bar('cloud_cover_low')}${bar('cloud_cover_mid')}${bar('cloud_cover_high')}</div>`;

                // Rain probability + storm risk
                const pp = _mnum(h, 'precipitation_probability', i);
                const risk = stormRiskAt(h, i);
                const rbg = risk === 'HIGH' ? '#ff453a' : risk === 'MOD' ? '#ff9f0a' : '#2c2c2e';
                const ph = pp != null ? Math.max(0, Math.min(100, pp)) : 0;
                rain += `<div ${cellBase(i)}height:16px;position:relative;background:${rbg};${sel(i)}">` +
                    `<div style="position:absolute;left:1px;right:1px;bottom:0;height:${(ph / 100 * 16).toFixed(1)}px;background:#5ac8fa;opacity:${pp != null ? (0.3 + 0.7 * ph / 100).toFixed(2) : 0};"></div>` +
                    (risk === 'HIGH' ? '<div style="position:absolute;inset:0;font-size:12px;line-height:16px;text-align:center;">⚡</div>' : '') + '</div>';

                // Freezing level
                const fl = freezingLevelFt(h, i);
                const fbg = fl == null ? '#3a3a3c' : fl < elev + 3000 ? '#ff453a' : fl < elev + 8000 ? '#ff9f0a' : '#2c2c2e';
                const ffg = fl != null && fl < elev + 8000 ? (fl < elev + 3000 ? '#fff' : '#000') : '#ddd';
                frz += `<div ${cellTxt(i)}height:16px;position:relative;overflow:visible;background:${fbg};${pastImg(i)}${sel(i)}">${i % lblStep === 0 && fl != null ? spill(altThousands(fl), ffg, haloOf(fbg, i)) : ''}</div>`;

                // QNH / density altitude
                const q = _mnum(h, 'pressure_msl', i), q3 = i >= 3 ? _mnum(h, 'pressure_msl', i - 3) : null;
                const dq = (q != null && q3 != null) ? q - q3 : null;
                const arrow = dq != null && Math.abs(dq) >= 1 ? (dq > 0 ? '↑' : '↓') : '';
                const tt = _mnum(h, 'temperature_2m', i);
                const da = (q != null && tt != null) ? densityAltitudeFt(tt, q, elev) : null;
                const dbg = da == null ? '#3a3a3c' : da > elev + 4000 ? '#ff453a' : da > elev + 2000 ? '#ff9f0a' : '#2c2c2e';
                const arrowHtml = arrow ? `<span style="color:${dq > 0 ? '#32d74b' : '#ff9f0a'};">${arrow}</span>` : '';
                qnh += `<div ${cellTxt(i)}position:relative;overflow:visible;${sel(i)}"><div style="height:16px;background:#2c2c2e;${pastImg(i)}"></div><div style="height:3px;background:${dbg};${pastImg(i)}"></div>` +
                    (i % lblStep === 0 && q != null ? spill(pressNum(q) + arrowHtml, '#ddd') : '') + '</div>';   // trend for other hours: tap detail
            }
            let detail = '<div style="font-size:12px;color:var(--sub-text);margin-top:6px;">Tap an hour for details.</div>';
            if (_trendSel != null && _trendSel >= 0 && _trendSel < N) {
                const i = _trendSel;
                const cat = modelFlightCategory(h, i), ce = modelCeilingFt(h, i);
                const when = _trendHourDate(h, i);
                const tc = when ? tafCategoryAt(taf, units, new Date(when.getTime() + 1800000)) : null;
                const w = trendWindAt(h, i, mins, rwy);
                const v = h.visibility && typeof h.visibility[i] === 'number' ? (h.visibility[i] / 1609.34) : null;
                const pc = k => h[k] && typeof h[k][i] === 'number' ? Math.round(h[k][i]) : '–';
                const o = obsForHour(h, i);
                let obsPart = null;
                if (o) {
                    obsPart = `OBS ${fmtHM(o.ms)} ${o.cat || '–'}` +
                        ` ${o.temp != null ? tempNum(o.temp) : '–'}/${o.dewp != null ? tempNum(o.dewp) : '–'}°${getTempUnit() === 'f' ? 'F' : 'C'}` +
                        ` wind ${o.wdir != null && o.wdir !== 'VRB' ? String(Math.round(o.wdir)).padStart(3, '0') + '°' : 'VRB'} ${o.wspd != null ? windSpeedNum(o.wspd) : '–'}${o.wgst ? 'G' + windSpeedNum(o.wgst) : ''} ${windUnitLabel()}` +
                        ` vis ${o.visSM != null ? o.visSM : '–'} SM` +
                        ` ${o.ceilFt != null ? 'ceiling ' + formatAltDisplay(Number(o.ceilFt)) : 'no ceiling reported'}`;
                }
                const risk = stormRiskAt(h, i), fl = freezingLevelFt(h, i);
                const q = _mnum(h, 'pressure_msl', i), q3 = i >= 3 ? _mnum(h, 'pressure_msl', i - 3) : null, tt = _mnum(h, 'temperature_2m', i);
                const pp = _mnum(h, 'precipitation_probability', i), cape = _mnum(h, 'cape', i), li = _mnum(h, 'lifted_index', i);
                const da = (q != null && tt != null) ? Math.round(densityAltitudeFt(tt, q, elev)) : null;
                const parts = [
                    _meteoZLabel(h.time[i], i), i < nowIdx ? 'past' : null, obsPart, 'Est. ' + (cat || '–'),
                    ce != null ? `ceiling ${formatAltDisplay(ce, { approx: true })} est.` : 'no ceiling',
                    'vis ' + (v != null ? (v >= 10 ? '10+' : v.toFixed(1)) + ' SM' : '–'),
                    'TAF ' + (tc || '–'),
                    `wind ${w.dirTrue != null ? String(Math.round(w.dirTrue)).padStart(3, '0') + '°T' : 'VRB'} ${windSpeedNum(w.steady)}${w.gust > 0 ? 'G' + windSpeedNum(w.gust) : ''} ${windUnitLabel()}`,
                    rwy ? `XW ${formatWindSpeed(w.xw)} (RWY ${rwy})` : null,
                    `cloud L/M/H ${pc('cloud_cover_low')}/${pc('cloud_cover_mid')}/${pc('cloud_cover_high')}%`,
                    `rain ${pp != null ? Math.round(pp) + '%' : '–'}`,
                    `storm ${risk || 'low'} (CAPE ${cape != null ? Math.round(cape) : '–'} J/kg, LI ${li != null ? li.toFixed(1) : '–'})`,
                    `freezing level ${fl != null ? formatAltDisplay(fl) + ' AMSL' : '–'}`,
                    q != null ? (getPressUnit() === 'inhg' ? `MSLP (model) ${pressStr(q)} / ${Math.round(q)} hPa` : `MSLP (model) ${Math.round(q)} hPa / ${(q * 0.02953).toFixed(2)} inHg`) : null,
                    (q != null && q3 != null) ? `3-h ${_dQnhStr(q - q3)}` : null,
                    da != null ? `DA ${formatAltDisplay(da)}` : null
                ].filter(Boolean).map(escHtml);
                detail = `<div style="font-size:12px;color:#ddd;margin-top:6px;line-height:1.5;">${parts.join(' · ')}` +
                    (w.violations.length ? `<div style="color:#ff453a;">${w.violations.map(escHtml).join(' · ')}</div>` : '') + '</div>';
            }
            const html = `<div style="margin-top:8px;">
                ${hasObs ? `<div style="${lbl}margin-top:0;">OBS <span style="color:var(--sub-text);">· real METAR category (past hours)</span></div><div style="${rowCss}">${obsR}</div>` : ''}
                <div style="${lbl}">Est. category <span style="color:var(--sub-text);">· ⚠ worse than TAF</span></div>
                ${check.offBy >= 2 ? `<div style="font-size:12px;color:#ff9f0a;margin:2px 0 3px;line-height:1.35;">⚠ Model disagrees with the current METAR (model ${escHtml(check.model)}, METAR ${escHtml(check.metar)}) — treat model visibility/cloud as unreliable right now.</div>` : ''}
                <div style="${rowCss}">${cats}</div>
                <div style="${lbl}margin-top:2px;">TAF</div>
                <div style="${rowCss}">${tafs}</div>
                <div style="${lbl}">Wind ${windUnitLabel()} <span style="color:var(--sub-text);">· steady${mins ? '' : ' · set minimums'}</span></div>
                <div style="${rowCss}">${winds}</div>
                ${anyGust ? `<div style="${lbl}margin-top:3px;">Gust ${windUnitLabel()} <span style="color:var(--sub-text);">· shown when ${windSpeedNum(10)}+ ${windUnitLabel()} above steady</span></div>
                <div style="${rowCss}">${gusts}</div>` : ''}
                <div style="${lbl}">Cloud L / M / H</div>
                <div style="${rowCss}">${clouds}</div>
                <div style="${lbl}">Rain % / Storm <span style="color:var(--sub-text);">· ⚡ high risk, amber moderate</span></div>
                <div style="${rowCss}">${rain}</div>
                <div style="${lbl}">Freezing lvl <span style="color:var(--sub-text);">· k${altUnitLabel()} AMSL</span></div>
                <div style="${rowCss}">${frz}</div>
                <div style="${lbl}">Model MSLP / DA <span style="color:var(--sub-text);">· not an altimeter setting · ${getPressUnit() === 'inhg' ? 'inHg' : 'hPa'}, ↑↓ 3-h change, bar = density alt.</span></div>
                <div style="${rowCss}">${qnh}</div>
                <div style="font-size:12px;color:var(--sub-text);margin-top:6px;">
                    <span style="color:#32d74b;">■</span> VFR <span style="color:#0a84ff;">■</span> MVFR <span style="color:#ff453a;">■</span> IFR <span style="color:#bf5af2;">■</span> LIFR · wind check (steady, gust, crosswind) <span style="color:#32d74b;">■</span> ok <span style="color:#ff9f0a;">■</span> within 3 kt <span style="color:#ff453a;">■</span> over limit · darker = past</div>
                ${detail}
                <div style="font-size:12px;color:var(--sub-text);margin-top:6px;line-height:1.4;">Model estimates (Open-Meteo) — cloud base estimated from temp/dew-point spread; models handle fog poorly. OBS row = real METARs. Advisory only.</div>
            </div>`;
            targets.forEach(t => { t.innerHTML = html; });
            try { renderTrendCompare(); } catch (e) { console.warn('[compare]', e); }
        }

        // ── Compare models (5.28.0) ──────────────────────────────────────
        // One Open-Meteo request for four extra models, only while the section is open; cached on the device
        // for 30 min. "Auto" = the trend's own best_match data (meteoDataCache), so it costs nothing extra.
        // Multi-model responses suffix every hourly key with the model name (e.g. visibility_gfs_seamless).
        const MC_MODELS = [
            { id: 'best_match', name: 'Auto' },
            { id: 'gfs_seamless', name: 'GFS' },
            { id: 'ecmwf_ifs025', name: 'ECMWF' },
            { id: 'icon_seamless', name: 'ICON' },
            { id: 'jma_seamless', name: 'JMA' }
        ];
        const MC_VARS = ['visibility', 'cloud_cover_low', 'cloud_cover_mid', 'temperature_2m', 'dewpoint_2m', 'wind_speed_10m', 'wind_gusts_10m', 'wind_direction_10m', 'precipitation_probability', 'precipitation'];
        const MC_TTL = 30 * 60000;
        const _mc = { key: null, data: null, loading: false, err: null, ts: 0, req: 0 };

        function trendCompareOpen() { try { return localStorage.getItem('efb_trendcmp_open') === '1'; } catch (e) { return false; } }
        function trendCompareToggle() {
            const open = !trendCompareOpen();
            try { localStorage.setItem('efb_trendcmp_open', open ? '1' : '0'); } catch (e) {}
            renderTrendCompare();
            if (open) { const el = document.getElementById(_mcVisibleId()); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        }
        function _mcVisibleId() {
            const a = document.getElementById('trendCompare2');
            return a && a.offsetParent ? 'trendCompare2' : 'trendCompare';
        }
        function _mcKey(a) { return a ? (Number(a.lat).toFixed(2) + ',' + Number(a.lon).toFixed(2)) : null; }

        // Split a multi-model response into one hourly object per model (same shape as meteoDataCache).
        function _mcSplit(hourly) {
            const out = {};
            if (!hourly || !Array.isArray(hourly.time)) return out;
            MC_MODELS.slice(1).forEach(m => {
                const o = { time: hourly.time };
                let any = false;
                MC_VARS.forEach(v => {
                    const arr = hourly[v + '_' + m.id];
                    if (Array.isArray(arr)) { o[v] = arr; if (arr.some(x => typeof x === 'number')) any = true; }
                });
                if (any) out[m.id] = o;
            });
            return out;
        }

        async function _mcLoad() {
            const a = (typeof _meteoLast !== 'undefined') ? _meteoLast : null;
            const key = _mcKey(a);
            if (!key || _mc.loading) return;
            const ck = 'efb_mc_' + key;
            try {
                const c = JSON.parse(localStorage.getItem(ck) || 'null');
                if (c && c.ts && Date.now() - c.ts < MC_TTL && c.data) { Object.assign(_mc, { key, data: c.data, ts: c.ts, err: null }); renderTrendCompare(); return; }
            } catch (e) {}
            const my = ++_mc.req;
            Object.assign(_mc, { key, data: null, loading: true, err: null });
            renderTrendCompare();
            try {
                const url = `https://api.open-meteo.com/v1/forecast?latitude=${a.lat}&longitude=${a.lon}&hourly=${MC_VARS.join(',')}` +
                    `&models=${MC_MODELS.slice(1).map(m => m.id).join(',')}&wind_speed_unit=kn&past_hours=6&forecast_hours=24&timezone=auto`;
                const res = await fetchWithTimeout(url, {}, 12000);
                const j = await res.json();
                if (my !== _mc.req) return;
                if (!res.ok || !j || !j.hourly) throw new Error((j && j.reason) || ('HTTP ' + res.status));
                const data = _mcSplit(j.hourly);
                if (!Object.keys(data).length) throw new Error('no model data');
                Object.assign(_mc, { data, ts: Date.now(), loading: false });
                try {   // one entry per location; drop the others so the device store stays small
                    Object.keys(localStorage).filter(k => k.startsWith('efb_mc_') && k !== ck).forEach(k => localStorage.removeItem(k));
                    localStorage.setItem(ck, JSON.stringify({ ts: _mc.ts, data }));
                } catch (e) {}
            } catch (e) {
                if (my !== _mc.req) return;
                Object.assign(_mc, { loading: false, err: String((e && e.message) || e).slice(0, 80) });
            }
            renderTrendCompare();
        }
        function trendCompareRetry() { _mc.key = null; _mc.err = null; _mcLoad(); }

        // Index in a model's own time list for the trend hour h.time[i] (lists normally match 1:1).
        function _mcIdx(hm, t, i) {
            if (!hm || !hm.time) return -1;
            if (hm.time[i] === t) return i;
            return hm.time.indexOf(t);
        }

        // Category + values for one model hour. Models without visibility get a ceiling-only category (ceilOnly).
        function _mcHour(hm, j) {
            if (!hm || j < 0) return null;
            const n = k => _mnum(hm, k, j);
            const ce = modelCeilingFt(hm, j);
            const visM = n('visibility');
            const hasCloud = n('cloud_cover_low') != null || n('cloud_cover_mid') != null;
            let cat = null, ceilOnly = false;
            if (visM != null) cat = modelFlightCategory(hm, j);
            else if (hasCloud) { cat = _catFrom(ce, null); ceilOnly = true; }
            const steady = n('wind_speed_10m'), g = n('wind_gusts_10m');
            return { cat, ceilOnly, ce, vis: visM != null ? visM / 1609.34 : null, dir: n('wind_direction_10m'), steady, gust: g != null && steady != null && g - steady >= 10 ? g : null,
                     gustRaw: g, pop: n('precipitation_probability'), mm: n('precipitation') };
        }

        // All five models for trend hour i.
        function _mcRow(h, i) {
            const t = h.time[i];
            return MC_MODELS.map(m => {
                const hm = m.id === 'best_match' ? h : (_mc.data && _mc.data[m.id]);
                return Object.assign({ id: m.id, name: m.name }, _mcHour(hm, m.id === 'best_match' ? i : _mcIdx(hm, t, i)) || { cat: null });
            });
        }

        // Agreement of the models with a category: green same, amber 1 apart, red 2+ apart or wind/gust spread >= 10 kt.
        function _mcAgree(row) {
            const r = row.filter(x => x.cat).map(x => _CAT_RANK[x.cat]);
            const w = row.map(x => x.steady).filter(x => x != null), g = row.map(x => x.gustRaw).filter(x => x != null);
            if (r.length < 2) return null;
            const spread = Math.max(...r) - Math.min(...r);
            const wSp = w.length > 1 ? Math.max(...w) - Math.min(...w) : 0, gSp = g.length > 1 ? Math.max(...g) - Math.min(...g) : 0;
            return { level: spread >= 2 || wSp >= 10 || gSp >= 10 ? 2 : spread === 1 ? 1 : 0, spread, wSp, gSp, n: r.length };
        }

        // Which model matched the real METARs best over the past hours shown (up to 6).
        function _mcClosest(h, nowIdx) {
            if (!obsHistory || !obsHistory.length) return null;
            const score = {};
            let hours = 0;
            for (let i = Math.max(0, nowIdx - 6); i < nowIdx; i++) {
                const o = obsForHour(h, i);
                if (!o || !_CAT_RANK.hasOwnProperty(o.cat)) continue;
                hours++;
                _mcRow(h, i).forEach(x => {
                    if (!x.cat) return;
                    const oc = x.ceilOnly ? _catFrom(o.ceilFt != null ? Number(o.ceilFt) : null, null) : o.cat;
                    const s = score[x.id] || (score[x.id] = { name: x.name, n: 0, same: 0, wErr: 0, wN: 0 });
                    s.n++; if (oc === x.cat) s.same++;
                    if (o.wspd != null && x.steady != null) { s.wErr += Math.abs(o.wspd - x.steady); s.wN++; }
                });
            }
            const list = Object.values(score).filter(s => s.n);
            if (!hours || !list.length) return null;
            list.forEach(s => { s.w = s.wN ? s.wErr / s.wN : 99; s.pct = s.same / s.n; });
            list.sort((a, b) => b.pct - a.pct || a.w - b.w);
            return { best: list[0], hours };
        }

        function renderTrendCompare() {
            const targets = ['trendCompare', 'trendCompare2'].map(id => document.getElementById(id)).filter(Boolean);
            if (!targets.length) return;
            const h = meteoDataCache;
            if (!h || !h.time || !h.time.length) { targets.forEach(t => { t.innerHTML = ''; }); return; }
            const open = trendCompareOpen();
            const btn = 'background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.2);color:#fff;padding:2px 7px;border-radius:4px;font-size:12px;font-weight:700;cursor:pointer;';
            const head = `<div class="mc-head" role="button" tabindex="0" onclick="trendCompareToggle()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();trendCompareToggle();}" aria-expanded="${open}" style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;padding:8px 0 4px;border-top:1px solid rgba(255,255,255,0.08);margin-top:10px;">
                <span style="font-size:12px;font-weight:800;letter-spacing:0.6px;color:#ddd;">${open ? '▾' : '▸'} COMPARE MODELS <span style="font-weight:600;color:var(--sub-text);letter-spacing:0;">· Auto · GFS · ECMWF · ICON · JMA</span></span>
                <span style="font-size:12px;color:var(--sub-text);">${open ? 'hide' : 'show'}</span></div>`;
            if (!open) { targets.forEach(t => { t.innerHTML = head; }); return; }
            const key = _mcKey((typeof _meteoLast !== 'undefined') ? _meteoLast : null);
            if (key && _mc.key !== key && !_mc.loading) { setTimeout(_mcLoad, 0); }
            const N = h.time.length;
            const nowIdx = meteoIndexAt(h, Date.now());
            const lbl = 'font-size:12px;font-weight:700;letter-spacing:0.6px;color:var(--sub-text);text-transform:uppercase;margin:5px 0 2px;';
            const rowCss = `display:grid;grid-template-columns:repeat(${N},minmax(0,1fr));margin:0 calc(15px - (100% - 30px)/${2 * (N - 1)});`;
            const past = i => i < nowIdx ? 'filter:brightness(0.62);' : '';
            const sel = i => _trendSel === i ? 'outline:2px solid #fff;outline-offset:-2px;' : '';
            const cell = i => `onclick="trendStripTap(${i})" style="cursor:pointer;min-width:0;overflow:hidden;box-shadow:inset -1px 0 0 rgba(0,0,0,0.35);${past(i)}`;
            const rows = MC_MODELS.map(() => ''), ceilOnlyIds = new Set();
            let agree = '';
            const loaded = !!(_mc.data && _mc.key === key);
            for (let i = 0; i < N; i++) {
                const row = _mcRow(h, i);
                row.forEach((x, k) => {
                    if (x.ceilOnly) ceilOnlyIds.add(x.id);
                    const bg = x.cat ? _CAT_COLOR[x.cat] : '#3a3a3c';
                    const hatch = x.ceilOnly ? 'background-image:repeating-linear-gradient(135deg,rgba(0,0,0,0.35) 0 2px,transparent 2px 5px);' : '';
                    rows[k] += `<div ${cell(i)}height:12px;background:${bg};${hatch}${sel(i)}"></div>`;
                });
                const ag = _mcAgree(row);
                const abg = !ag ? '#3a3a3c' : ['#32d74b', '#ff9f0a', '#ff453a'][ag.level];
                agree += `<div ${cell(i)}height:8px;background:${abg};${sel(i)}"></div>`;
            }
            let status = '';
            if (!loaded && _mc.loading) status = '<div style="font-size:12px;color:var(--sub-text);margin:4px 0;">Loading GFS / ECMWF / ICON / JMA…</div>';
            else if (!loaded && _mc.err) status = `<div style="font-size:12px;color:#ff9f0a;margin:4px 0;">Other models unavailable (${escHtml(_mc.err)}). <button type="button" onclick="trendCompareRetry()" style="${btn}">Retry</button></div>`;
            let html = head + status;
            MC_MODELS.forEach((m, k) => {
                const missing = m.id !== 'best_match' && loaded && !_mc.data[m.id];
                html += `<div style="${lbl}">${escHtml(m.name)}${ceilOnlyIds.has(m.id) ? ' <span style="color:var(--sub-text);">· ceiling only (no visibility)</span>' : ''}${missing ? ' <span style="color:var(--sub-text);">· no data here</span>' : ''}</div><div style="${rowCss}">${rows[k]}</div>`;
            });
            html += `<div style="${lbl}margin-top:6px;">Agreement <span style="color:var(--sub-text);">· <span style="color:#32d74b;">■</span> same <span style="color:#ff9f0a;">■</span> 1 apart <span style="color:#ff453a;">■</span> 2+ apart / wind ${windSpeedNum(10)}+ ${windUnitLabel()}</span></div><div style="${rowCss}">${agree}</div>`;
            const cl = loaded ? _mcClosest(h, nowIdx) : null;
            if (cl) html += `<div class="mc-closest" style="font-size:12px;color:#ddd;margin-top:6px;">Closest to the METAR, last ${cl.hours} h: <b>${escHtml(cl.best.name)}</b> (${cl.best.same}/${cl.best.n} h same category${cl.best.wN ? `, wind ±${windSpeedNum(cl.best.w)} ${windUnitLabel()}` : ''})</div>`;
            if (_trendSel != null && _trendSel >= 0 && _trendSel < N) {
                const i = _trendSel;
                const when = _trendHourDate(h, i);
                const ts = when ? tafStateAt((typeof tafDataCache !== 'undefined') ? tafDataCache : null, (typeof tafUnitsCache !== 'undefined') ? tafUnitsCache : null, new Date(when.getTime() + 1800000)) : null;
                const td = 'padding:2px 6px 2px 0;white-space:nowrap;';
                const dirS = d => d != null ? String(Math.round(d) % 360 || 360).padStart(3, '0') + '°' : '–';
                let t = `<table class="mc-detail" style="font-size:12px;color:#ddd;border-collapse:collapse;margin-top:6px;"><tr style="color:var(--sub-text);"><td style="${td}">${escHtml(_meteoZLabel(h.time[i], i))}</td><td style="${td}">Cat</td><td style="${td}">Ceiling</td><td style="${td}">Vis</td><td style="${td}">Wind ${windUnitLabel()}</td><td style="${td}">Rain</td></tr>`;
                _mcRow(h, i).forEach(x => {
                    if (x.cat == null && x.steady == null) { t += `<tr><td style="${td}">${escHtml(x.name)}</td><td style="${td}" colspan="5">–</td></tr>`; return; }
                    t += `<tr><td style="${td}font-weight:700;">${escHtml(x.name)}</td>` +
                        `<td style="${td}color:${x.cat ? _CAT_COLOR[x.cat] : 'var(--sub-text)'};font-weight:700;">${escHtml(x.cat || '–')}${x.ceilOnly ? '*' : ''}</td>` +
                        `<td style="${td}">${x.ce != null ? escHtml(formatAltDisplay(x.ce, { approx: true })) : 'none'}</td>` +
                        `<td style="${td}">${x.vis != null ? (x.vis >= 10 ? '10+' : x.vis.toFixed(1)) + ' SM' : '–'}</td>` +
                        `<td style="${td}">${dirS(x.dir)} ${x.steady != null ? windSpeedNum(x.steady) : '–'}${x.gust != null ? 'G' + windSpeedNum(x.gust) : ''}</td>` +
                        `<td style="${td}">${x.pop != null ? Math.round(x.pop) + '%' : x.mm != null ? x.mm.toFixed(1) + ' mm' : '–'}</td></tr>`;
                });
                if (ts) {
                    const tw = ts.wind;
                    t += `<tr style="border-top:1px solid rgba(255,255,255,0.12);"><td style="${td}font-weight:700;">TAF</td><td style="${td}color:${_CAT_COLOR[ts.cat] || 'var(--sub-text)'};font-weight:700;">${escHtml(ts.cat || '–')}${ts.temp ? ' / ' + escHtml(ts.temp.type) + ' ' + escHtml(ts.temp.cat) : ''}</td>` +
                        `<td style="${td}">${ts.ceil != null && ts.ceil < 9999 ? escHtml(formatAltDisplay(ts.ceil)) : 'none'}</td><td style="${td}">${ts.vis != null ? (ts.vis >= 10 ? '10+' : (+ts.vis).toFixed(1)) + ' SM' : '–'}</td>` +
                        `<td style="${td}">${tw && tw.spd != null ? (tw.dir != null && tw.dir !== 'VRB' ? dirS(tw.dir) : 'VRB') + ' ' + windSpeedNum(tw.spd) + (tw.gust ? 'G' + windSpeedNum(tw.gust) : '') : '–'}</td><td style="${td}"></td></tr>`;
                } else t += `<tr><td style="${td}font-weight:700;">TAF</td><td style="${td}" colspan="5">not covering this hour</td></tr>`;
                html += t + '</table>' + (ceilOnlyIds.size ? '<div style="font-size:12px;color:var(--sub-text);">* ceiling only: this model gives no visibility here.</div>' : '');
            } else html += '<div style="font-size:12px;color:var(--sub-text);margin-top:6px;">Tap an hour to see each model side by side with the TAF.</div>';
            html += `<div style="font-size:12px;color:var(--sub-text);margin-top:6px;line-height:1.4;">Model estimates (Open-Meteo), wind direction true. Ceilings estimated from cloud cover and the temperature / dew-point spread. Where the models disagree, expect the forecast to be less reliable. Advisory only.${loaded && _mc.ts ? ' Downloaded ' + escHtml(_ageTxt(_mc.ts)) + '.' : ''}</div>`;
            targets.forEach(t => { t.innerHTML = html; });
        }

        // ================================================================
        // METEOGRAM TAP → WINDS ALOFT DETAIL MODAL
        // ================================================================
        // Axis label in Zulu. Open-Meteo (timezone=auto) returns local airport time,
        // so subtract the station's UTC offset. (Previously the index was printed as
        // "Nz", which was wrong at every airport not on UTC and after the window moved.)
        function _meteoZLabel(localIso, i) {
            const m = /T(\d{2}):(\d{2})/.exec(localIso || '');
            if (!m) return `+${i}h`;
            const ms = Date.UTC(+/^(\d{4})/.exec(localIso)[1], +/-(\d{2})-/.exec(localIso)[1] - 1, +/-(\d{2})T/.exec(localIso)[1], +m[1], +m[2]) - Math.round(stationOffsetSec) * 1000;
            if (!isFinite(ms)) return `+${i}h`;
            const eff = tzEffective(), p = tzParts(ms, eff);
            const lc = x => x.replace(/Z$/, 'z');
            return p.mi ? lc(fmtHM(ms)) : `${_p2(p.h)}${lc(eff.suffix)}`;
        }

        let _windsAloftHour = 0; // currently displayed hour index

        function _meteoXtoHour(canvas, clientX) {
            const rect  = canvas.getBoundingClientRect();
            const cssW  = rect.width || 340;
            const x     = clientX - rect.left;
            const padL  = 15, padR = 15;
            const last  = Math.max(0, meteoLen(meteoDataCache) - 1);
            const raw   = ((x - padL) / (cssW - padL - padR)) * last;
            return Math.max(0, Math.min(last, Math.round(raw)));
        }

        function meteoTap(event, canvas) {
            if (!meteoDataCache) return;
            const clientX = (event.changedTouches?.[0] ?? event).clientX;
            const hour    = _meteoXtoHour(canvas, clientX);
            showWindsAloftModal(hour);
        }

        function meteoNavHour(delta) {
            showWindsAloftModal(Math.max(0, Math.min(Math.max(0, meteoLen(meteoDataCache) - 1), _windsAloftHour + delta)));
        }

        function meteoSliderChange(val) {
            showWindsAloftModal(parseInt(val, 10));
        }

        function showWindsAloftModal(hour) {
            const h = meteoDataCache;
            if (!h) return;

            _windsAloftHour = hour;
            const nowIndex = meteoIndexAt(h, Date.now());
            const p2 = n => String(n).padStart(2, '0');

            // ── Header: local time · Zulu · relative, plus date when not today ──
            let lclTxt = `${p2(hour)}:00`;
            let dateTxt = '';
            const tStr = (h.time && h.time[hour]) || '';
            const tm = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(tStr);
            if (tm) lclTxt = `${tm[4]}:${tm[5]}`;
            const zms = meteoUtcMs(h, hour);
            if (isFinite(zms)) {
                const zp = tzParts(zms), np = tzParts(Date.now());
                if (zp.y !== np.y || zp.mo !== np.mo || zp.d !== np.d) {
                    dateTxt = fmtDay(zms) + ' ' + zp.d + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][zp.mo - 1];
                }
            }
            const zTxt = isFinite(zms) ? fmtHM(zms) : '--:--' + tzSuffix();
            const rel = hour - nowIndex;
            const relTxt = rel === 0 ? 'NOW' : (rel > 0 ? `+${rel} h` : `−${-rel} h`);
            const hourLabel = document.getElementById('windsAloftHourLabel');
            const nowBadge  = document.getElementById('windsAloftNowBadge');
            const slider    = document.getElementById('windsAloftSlider');
            if (hourLabel) hourLabel.innerHTML = `<span>${escHtml(zTxt)}</span><span style="font-size:12px;font-weight:700;color:var(--sub-text);">${tzMode() === 'utc' ? ' · ' + escHtml(lclTxt) + ' LCL' : ''} · ${escHtml(relTxt)}</span>`;
            if (nowBadge)  nowBadge.textContent  = dateTxt;
            if (slider)    { slider.max = Math.max(0, meteoLen(h) - 1); slider.value = hour; }

            // ── SURFACE summary card ──
            const num = k => (h[k] && typeof h[k][hour] === 'number' && isFinite(h[k][hour])) ? h[k][hour] : null;
            const mins = (typeof activeMinsProfile !== 'undefined') ? activeMinsProfile : null;
            const rwy = document.getElementById('rwySelect')?.value || '';
            const elev = _stationElevFt();
            const cat = modelFlightCategory(h, hour);
            const ce = modelCeilingFt(h, hour);
            const w = trendWindAt(h, hour, mins, rwy);
            const vis = num('visibility') != null ? num('visibility') / 1609.34 : null;
            const tt = num('temperature_2m'), td = num('dewpoint_2m');
            const q = num('pressure_msl');
            const q3 = hour >= 3 && h.pressure_msl && typeof h.pressure_msl[hour - 3] === 'number' ? h.pressure_msl[hour - 3] : null;
            const da = (q != null && tt != null) ? densityAltitudeFt(tt, q, elev) : null;
            const pp = num('precipitation_probability');
            const risk = stormRiskAt(h, hour);
            const fl = freezingLevelFt(h, hour);
            const viol = (w.violations || []).join('|');
            const RED = '#ff453a';
            const chip = (label, c) => `<span style="display:inline-block;padding:2px 8px;border-radius:6px;font-size:12px;font-weight:800;background:${c ? _CAT_COLOR[c] : '#3a3a3c'};color:${c ? '#000' : '#ddd'};">${escHtml(label)} ${escHtml(c || '–')}</span>`;
            let chips = chip('MODEL', cat);
            if (hour < nowIndex) {
                const o = obsForHour(h, hour);
                if (o) chips += ' ' + chip('OBS', _CAT_RANK[o.cat] != null ? o.cat : null);
            }
            try {
                const when = _trendHourDate(h, hour);
                const taf = (typeof tafDataCache !== 'undefined') ? tafDataCache : null;
                const units = (typeof tafUnitsCache !== 'undefined') ? tafUnitsCache : null;
                const tc = (when && taf) ? tafCategoryAt(taf, units, new Date(when.getTime() + 1800000)) : null;
                if (tc) chips += ' ' + chip('TAF', tc);
            } catch (e) { /* TAF chip is optional */ }

            const cell = (label, value, color) => `<div style="min-width:0;"><div style="font-size:12px;font-weight:700;letter-spacing:0.5px;color:var(--sub-text);text-transform:uppercase;">${escHtml(label)}</div><div style="font-size:13px;font-weight:700;font-family:'SF Mono',monospace;color:${color || '#fff'};margin-top:1px;overflow-wrap:anywhere;">${value}</div></div>`;
            const windTxt = (num('wind_speed_10m') == null) ? '–'
                : `${w.dirTrue != null ? String(Math.round(w.dirTrue)).padStart(3, '0') + '°' : 'VRB'} ${windSpeedNum(w.steady)}${w.gust > 0 ? 'G' + windSpeedNum(w.gust) : ''} ${windUnitLabel()}`;
            const windBad = /Steady|Peak|Gust/.test(viol);
            const xwTxt = rwy && num('wind_speed_10m') != null ? `${formatWindSpeed(w.xw)} · RWY ${rwy}` : '–';
            const ceBad = mins && ce != null && ce < mins.minCeil;
            const visBad = mins && vis != null && vis < mins.minVis;
            const spread = (tt != null && td != null) ? tt - td : null;
            const dq = (q != null && q3 != null) ? q - q3 : null;
            const pc = k => num(k) != null ? Math.round(num(k)) : '–';
            const surface = `<div style="margin:6px 16px 0;padding:12px;background:#141416;border:1px solid #2a2a2a;border-radius:12px;">
                <div style="font-size:12px;font-weight:800;letter-spacing:0.8px;color:var(--accent);margin-bottom:8px;">SURFACE</div>
                <div style="margin-bottom:10px;">${chips}</div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px 14px;">
                    ${cell('Wind', escHtml(windTxt), windBad ? RED : '')}
                    ${cell('Crosswind', escHtml(xwTxt), /Crosswind/.test(viol) ? RED : '')}
                    ${cell('Visibility', vis != null ? escHtml(formatVisDisplay(vis)) : '–', visBad ? RED : '')}
                    ${cell('Ceiling (est.)', ce != null ? escHtml(formatAltDisplay(ce, { approx: true })) : (cat ? 'none' : '–'), ceBad ? RED : '')}
                    ${cell('Cloud L/M/H', `${pc('cloud_cover_low')}/${pc('cloud_cover_mid')}/${pc('cloud_cover_high')}%`)}
                    ${cell('Temp / Dew', tt != null && td != null ? `${escHtml(String(tempNum(tt)))} / ${escHtml(tempStr(td))}` : '–')}
                    ${cell('Spread', spread != null ? `${tempDeltaNum(spread)}°${getTempUnit() === 'f' ? 'F' : 'C'}` : '–', spread != null && spread < 2 ? RED : '')}
                    ${cell('QNH', q != null ? escHtml(pressStr(q)) + (dq != null ? ` <span style="font-size:12px;color:${dq >= 0 ? '#32d74b' : '#ff9f0a'};">${escHtml(_dQnhStr(dq).replace(/ (hPa|inHg)$/, ''))}</span>` : '') : '–')}
                    ${cell('Density alt.', da != null ? escHtml(formatAltDisplay(da)) : '–')}
                    ${cell('Rain', pp != null ? Math.round(pp) + '%' : '–')}
                    ${cell('Storm risk', risk ? escHtml(risk) : (num('cape') != null || num('lifted_index') != null ? 'low' : '–'), risk === 'HIGH' ? RED : risk === 'MOD' ? '#ff9f0a' : '')}
                    ${cell('Freezing lvl', fl != null ? escHtml(formatAltDisplay(fl)) : '–')}
                </div>
            </div>`;

            // ── WINDS & TEMPS ALOFT: one row per level ──
            // Surface from the meteogram; aloft = the WINDS table's data (same model and interpolation).
            const WA_SHEET_ALTS = [3000, 6000, 9000, 12000, 18000, 24000];
            const waSet = waAloftSet(), waLbl = _waModelInfo(_waModel).label;
            const isaStd = ft => 15 - (2 * ft / 1000);
            const arrowSvg = (dir, spd) => {
                if (dir == null) return '';
                const col = spd >= 50 ? '#ff453a' : spd >= 30 ? '#ff9f0a' : '#0a84ff';
                return `<svg width="16" height="16" viewBox="0 0 18 18" style="flex-shrink:0"><g transform="translate(9,9) rotate(${dir})"><line x1="0" y1="6" x2="0" y2="-6" stroke="${col}" stroke-width="2" stroke-linecap="round"/><polygon points="0,-8 -3,-3 3,-3" fill="${col}"/></g></svg>`;
            };
            const levelData = [{ lv: { ft: 0, hPa: 'SFC' }, dir: h.wind_direction_10m?.[hour], spd: h.wind_speed_10m?.[hour], temp: h.temperature_2m?.[hour] }];
            WA_SHEET_ALTS.forEach(ft => {
                const w = waAloftAt(zms, ft);
                if (w) levelData.push({ lv: { ft, hPa: waLbl }, dir: w.lv ? null : w.dir, spd: w.spd, temp: w.t, rh: w.rh, lt: w.lv });
            });
            if (!waSet) ensureWindsGrid(false, true);
            const th = 'font-size:12px;font-weight:800;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.5px;padding:6px 8px;';
            let rows = `<div style="display:grid;grid-template-columns:92px minmax(0,1fr) 46px 58px;background:#111;border-bottom:1px solid #222;">
                <div style="${th}">Level</div><div style="${th}">Wind</div><div style="${th}">Temp</div><div style="${th}">ISA dev</div></div>`;
            levelData.forEach((entry, idx) => {
                const { lv, dir, spd, temp, rh, lt } = entry;
                const isSfc = lv.hPa === 'SFC';
                const dev = (temp != null && !isSfc) ? +(temp - isaStd(lv.ft)).toFixed(1) : null;
                const devStr = dev != null ? `${dev >= 0 ? '+' : ''}${tempDeltaNum(dev)}°` : '–';
                const devCol = dev == null ? 'var(--sub-text)' : dev > 5 ? 'var(--warn)' : dev < -5 ? '#64b5f6' : '#32d74b';
                const tmpCol = (temp != null && temp <= 0) ? 'var(--warn)' : '#ccc';
                let hazard = '';
                if (temp != null && temp <= 0 && temp > -20 && spd > 0 && (rh == null || rh >= WA_ICE_RH)) hazard = '❄️ Icing possible';
                else if (temp != null && temp <= -20)  hazard = '🧊 Ice crystals';
                else if (spd  != null && spd  >= 50)   hazard = '⚠️ Strong winds';
                else if (spd  != null && spd  >= 30)   hazard = '💨 Mod winds';
                let shearTag = '';
                if (idx > 0) {
                    const prev = levelData[idx - 1];
                    const altDiff = (lv.ft - prev.lv.ft) / 1000;
                    if (altDiff > 0 && spd != null && prev.spd != null) {
                        const shear = Math.abs(spd - prev.spd) / altDiff;
                        if (shear >= 3) shearTag = `<span style="font-size:12px;font-weight:700;color:${shear >= 10 ? '#ff453a' : '#ff9f0a'};white-space:nowrap;">shear ${Math.round(shear)} kt/1000ft</span>`;
                    }
                }
                const tags = [hazard ? `<span style="font-size:12px;color:var(--warn);white-space:nowrap;">${hazard}</span>` : '', shearTag].filter(Boolean).join(' ');
                const lvlTxt = isSfc ? 'Surface' : formatAltDisplay(lv.ft, { approx: true });
                rows += `<div style="display:grid;grid-template-columns:92px minmax(0,1fr) 46px 58px;border-top:1px solid #1e1e1e;background:${isSfc ? '#1a1a1a' : '#141414'};align-items:start;">
                    <div style="padding:8px;"><div style="font-size:12px;font-weight:800;color:var(--accent);font-family:'SF Mono',monospace;white-space:nowrap;">${escHtml(lvlTxt)}</div>
                        <div style="font-size:12px;color:var(--sub-text);margin-top:1px;">${isSfc ? 'SFC' : escHtml(lv.hPa) + ' model'}</div></div>
                    <div style="padding:8px;min-width:0;">
                        <div style="display:flex;align-items:center;gap:4px;">${arrowSvg(dir, spd)}<span style="font-size:12px;font-weight:700;color:#fff;font-family:'SF Mono',monospace;white-space:nowrap;">${lt ? 'LT VAR' : dir != null ? escHtml(`${String(Math.round(dir)).padStart(3,'0')}°/${windSpeedNum(spd)} ${windUnitLabel()}`) : '–'}</span></div>
                        ${tags ? `<div style="display:flex;flex-wrap:wrap;gap:2px 8px;margin-top:2px;">${tags}</div>` : ''}
                    </div>
                    <div style="padding:8px 4px;font-size:12px;font-weight:700;color:${tmpCol};font-family:'SF Mono',monospace;white-space:nowrap;">${temp != null ? escHtml(String(tempNum(temp))) + '°' : '–'}</div>
                    <div style="padding:8px 4px;font-size:12px;font-weight:700;color:${devCol};font-family:'SF Mono',monospace;white-space:nowrap;">${escHtml(devStr)}</div>
                </div>`;
            });
            const aloft = `<div style="margin:12px 16px 0;">
                <div style="font-size:12px;font-weight:800;letter-spacing:0.8px;color:var(--accent);margin-bottom:6px;">WINDS &amp; TEMPS ALOFT <span style="color:var(--sub-text);font-weight:600;">· ${getTempUnit() === 'f' ? '°F' : '°C'}</span></div>
                <div style="border:1px solid #222;border-radius:10px;overflow:hidden;">${rows}</div></div>`;

            const body = document.getElementById('windsAloftModalBody');
            if (!body) return;
            const aloftNote = !waSet ? 'Loading winds aloft…' : levelData.length < 2 ? 'No winds-aloft data for this hour' : `Aloft: same data as the WINDS table (${escHtml(waLbl)} model)`;
            body.innerHTML = `${surface}${aloft}<div style="font-size:12px;color:var(--sub-text);text-align:center;padding:12px 0 14px;">${aloftNote} · NWP model · advisory only</div>`;

            // ── Show modal (first time only — already visible when navigating) ──
            const modal = document.getElementById('windsAloftModal');
            const sheet = document.getElementById('windsAloftModalSheet');
            if (!modal || !sheet) return;
            if (modal.style.display !== 'flex') {
                modal.style.display = 'flex';
                sheet.getBoundingClientRect(); // force reflow before transform
                sheet.style.transform = 'translateY(0)';
            }
        }

        function closeWindsAloftModal() {
            const modal = document.getElementById('windsAloftModal');
            const sheet = document.getElementById('windsAloftModalSheet');
            if (sheet) sheet.style.transform = 'translateY(100%)';
            setTimeout(() => { if (modal) modal.style.display = 'none'; }, 320);
        }

        // ══ WINDS pane: ForeFlight-style winds & temps aloft grid ═════════════════════════
        // Rows = standard winds-aloft altitudes, columns = now … +24 h every 3 h. Data: Open-Meteo
        // pressure levels (wind, temp, humidity, geopotential height), fetched only when the pane is opened,
        // interpolated in height to each altitude (wind as u/v vectors so direction averages correctly).
        // The chosen model is shown; the other models load in the background so cells where the models
        // disagree can be flagged (a quick credibility check against any single forecast).
        const WA_HPA   = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200, 150];
        const WA_ALTS  = [3000, 6000, 9000, 12000, 18000, 24000, 30000, 34000, 39000];
        const WA_STEP  = 3, WA_COLS = 9, WA_TTL_MS = 30 * 60 * 1000;
        const WA_SPREAD_KT = 15;      // models more than this far apart (vector difference) → dashed cell
        const WA_ICE_RH    = 85;      // 0 to −20 °C with relative humidity ≥ this → ❄ (moist layer: icing possible)
        const WA_MODELS = [
            { id: 'best_match',    label: 'Auto',  name: 'Auto (Open-Meteo best match; in the US: NOAA HRRR, then GFS)' },
            { id: 'gfs_global',    label: 'GFS',   name: 'NOAA GFS (global, about 25 km)' },
            { id: 'ecmwf_ifs025',  label: 'ECMWF', name: 'ECMWF IFS (European centre, about 25 km)' },
            { id: 'icon_seamless', label: 'ICON',  name: 'DWD ICON (German weather service)' }
        ];
        let _waSets = {}, _waKey = '', _waReq = 0, _waErr = false, _waSrcOpen = false;
        const _waPending = new Set();
        let _waModel = (() => { try { const m = localStorage.getItem('efb_wa_model'); return WA_MODELS.some(x => x.id === m) ? m : 'best_match'; } catch (e) { return 'best_match'; } })();
        function _waCur() { return _waSets[_waModel] || null; }
        function _waModelInfo(id) { return WA_MODELS.find(m => m.id === id) || WA_MODELS[0]; }

        function _waUrl(lat, lon, model, rh) {
            const v = [];
            WA_HPA.forEach(p => { v.push(`wind_speed_${p}hPa`, `wind_direction_${p}hPa`, `temperature_${p}hPa`, `geopotential_height_${p}hPa`); if (rh !== false) v.push(`relative_humidity_${p}hPa`); });
            return `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${v.join(',')}` +
                   `&wind_speed_unit=kn&past_hours=6&forecast_hours=${WA_STEP * (WA_COLS - 1) + 1}&timeformat=unixtime&timezone=auto` +
                   `&models=${encodeURIComponent(model || 'best_match')}`;
        }
        // One model's data. If the humidity fields are refused (HTTP 400), ask again without them (no ❄ then).
        function _waFetch(a, model) {
            const go = rh => fetchWithTimeout(_waUrl(a.lat, a.lon, model, rh), {}, 10000)
                .then(r => (r.status === 400 && rh) ? go(false) : (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))));
            return go(true).then(d => { if (!d || !d.hourly || !Array.isArray(d.hourly.time)) throw new Error('no data'); return d; });
        }

        /** Wind/temp at altFt (MSL) for hourly index i, or null below the lowest usable level.
         *  Levels below the ground (model extrapolation) and within 1,500 ft of the field are skipped,
         *  as on the official winds-aloft forecast. Speed < 5 kt → lv (light and variable). */
        function windsAloftAt(h, i, altFt, elevFt) {
            const pts = [];
            const num = x => (typeof x === 'number' && isFinite(x)) ? x : null;
            WA_HPA.forEach(p => {
                const gh = h[`geopotential_height_${p}hPa`]?.[i], s = h[`wind_speed_${p}hPa`]?.[i], d = h[`wind_direction_${p}hPa`]?.[i];
                if (![gh, s, d].every(x => typeof x === 'number' && isFinite(x))) return;
                const ft = gh * 3.28084;
                if (ft < (elevFt || 0)) return;
                const r = d * Math.PI / 180;
                pts.push({ ft, u: -s * Math.sin(r), v: -s * Math.cos(r), t: num(h[`temperature_${p}hPa`]?.[i]), rh: num(h[`relative_humidity_${p}hPa`]?.[i]) });
            });
            if (altFt < (elevFt || 0) + 1500 || pts.length < 2) return null;
            pts.sort((a, b) => a.ft - b.ft);
            let k = pts.findIndex(p => p.ft >= altFt);
            if (k < 0) return null;                              // above the top level
            if (k === 0) { if (pts[0].ft - altFt > 500) return null; k = 1; }   // just under the lowest level: use it
            const a = pts[k - 1], b = pts[k], f = Math.max(0, Math.min(1, (altFt - a.ft) / ((b.ft - a.ft) || 1)));
            const lerp = key => (a[key] != null && b[key] != null) ? a[key] + (b[key] - a[key]) * f : (a[key] ?? b[key]);
            const u = a.u + (b.u - a.u) * f, v = a.v + (b.v - a.v) * f;
            const spd = Math.hypot(u, v);
            const dir = (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360;
            return { dir: Math.round(dir / 10) * 10 % 360 || 360, spd: Math.round(spd), t: lerp('t'), rh: lerp('rh'), u, v, lv: spd < 5 };
        }

        /** Lowest altitude (ft MSL, nearest 100) where the temperature falls to 0 °C, for hourly index i.
         *  { sfc: true } when it is already at or below 0 °C at the lowest level above the field; null if
         *  no level is at or below 0 °C (or no data). */
        function freezingLevelAt(h, i, elevFt) {
            const pts = [];
            WA_HPA.forEach(p => {
                const gh = h[`geopotential_height_${p}hPa`]?.[i], t = h[`temperature_${p}hPa`]?.[i];
                if (typeof gh !== 'number' || typeof t !== 'number' || !isFinite(gh) || !isFinite(t)) return;
                const ft = gh * 3.28084;
                if (ft >= (elevFt || 0)) pts.push({ ft, t });
            });
            if (!pts.length) return null;
            pts.sort((a, b) => a.ft - b.ft);
            if (pts[0].t <= 0) return { sfc: true };
            for (let k = 1; k < pts.length; k++) {
                if (pts[k].t <= 0) {
                    const a = pts[k - 1], b = pts[k], ft = a.ft + (b.ft - a.ft) * (a.t / (a.t - b.t));
                    return { ft: Math.round(ft / 100) * 100 };
                }
            }
            return null;
        }

        function _waTarget() {
            const a = (typeof _meteoLast !== 'undefined' && _meteoLast) ||
                      (typeof stationData !== 'undefined' && stationData && stationData.latitude != null ? { lat: stationData.latitude, lon: stationData.longitude, icao: stationData.icao } : null);
            return a ? { a, key: `${a.icao}|${(+a.lat).toFixed(2)}|${(+a.lon).toFixed(2)}` } : null;
        }
        /** The chosen model's WINDS data if it belongs to the airport now loaded, else null. */
        function waAloftSet() { const t = _waTarget(); return (t && t.key === _waKey && _waCur()) ? _waCur() : null; }
        /** WINDS-table wind/temp at altFt for the hour containing utcMs (null if not loaded / out of range). */
        function waAloftAt(utcMs, altFt) {
            const s = waAloftSet();
            if (!s || !isFinite(utcMs)) return null;
            const h = s.d.hourly, i = h.time.indexOf(Math.round(utcMs / 3600000) * 3600);
            return i < 0 ? null : windsAloftAt(h, i, altFt, _stationElevFt());
        }
        // The 24H trend rows and the hour sheet use the WINDS data: refresh them when it changes.
        function _waRefreshViews() {
            try { if (typeof meteoDataCache !== 'undefined' && meteoDataCache) renderWindsAloftTable(); } catch (e) { console.warn('[winds aloft] trend rows', e); }
            if (document.getElementById('windsAloftModal')?.style.display === 'flex' && typeof _windsAloftHour !== 'undefined') showWindsAloftModal(_windsAloftHour);
        }
        // Device copy of each model's data per airport: shown at once on the next app open
        // (no network call while under WA_TTL_MS old; up to WA_DISK_MS shown while it refreshes).
        const WA_DISK_MS = 3 * 3600000, WA_DISK_MAX = 12;
        function _waDiskKey(key, model) { return `efb_wacache_${model}_${key}`; }
        function _waDiskGet(key, model) {
            try {
                const o = JSON.parse(localStorage.getItem(_waDiskKey(key, model)) || 'null');
                return (o && o.ts && Date.now() - o.ts < WA_DISK_MS && o.d && o.d.hourly && Array.isArray(o.d.hourly.time)) ? o : null;
            } catch (e) { return null; }
        }
        function _waDiskPut(key, model, d) {
            try {
                localStorage.setItem(_waDiskKey(key, model), JSON.stringify({ ts: Date.now(), d }));
                const keys = Object.keys(localStorage).filter(k => k.startsWith('efb_wacache_'));
                if (keys.length > WA_DISK_MAX) keys.map(k => { let ts = 0; try { ts = JSON.parse(localStorage.getItem(k)).ts || 0; } catch (e) {} return [k, ts]; })
                    .sort((x, y) => x[1] - y[1]).slice(0, keys.length - WA_DISK_MAX).forEach(([k]) => localStorage.removeItem(k));
            } catch (e) { /* storage full: the device copy is optional */ }
        }
        function _waFromDisk(key, model) { if (_waSets[model]) return; const o = _waDiskGet(key, model); if (o) _waSets[model] = { d: o.d, at: o.ts }; }
        const _waPaneOpen = () => document.getElementById('weather-winds-pane')?.style.display === '';
        let _waBgTry = { tag: '', t: 0 }, _waMainTag = '';
        // bg = background load for the trend / hour sheet: chosen model only, at most once a minute per airport while it fails.
        function ensureWindsGrid(force, bg) {
            const t = _waTarget();
            const box = document.getElementById('windsGrid');
            if (!box) return;
            if (!t) { box.innerHTML = '<div class="sky-no-data" style="padding:24px 0;text-align:center;">Select Airport</div>'; return; }
            const { a, key } = t;
            if (key !== _waKey) { _waSets = {}; _waErr = false; _waKey = key; _waMainTag = ''; setDataAge('windsAge', 0); }
            const model = _waModel, tag = key + '|' + model;
            _waFromDisk(key, model);
            const s = _waSets[model];
            if (!force && s && Date.now() - s.at < WA_TTL_MS) { renderWindsGrid(); if (!bg) _waLoadOthers(a, key); return; }
            if (!force && _waMainTag === tag) { if (!s) box.innerHTML = '<div class="sky-no-data" style="padding:24px 0;text-align:center;">Loading winds aloft…</div>'; return; }   // already on its way
            if (bg) { if (_waBgTry.tag === tag && Date.now() - _waBgTry.t < 60000) return; _waBgTry = { tag, t: Date.now() }; }
            if (s) renderWindsGrid();                            // older device copy while the new one loads
            else box.innerHTML = '<div class="sky-no-data" style="padding:24px 0;text-align:center;">Loading winds aloft…</div>';
            const my = ++_waReq;
            _waMainTag = tag;
            _waFetch(a, model).then(d => {
                if (key !== _waKey) return;
                _waSets[model] = { d, at: Date.now() }; _waDiskPut(key, model, d);
                if (model !== _waModel) return;                  // switched meanwhile: kept for later
                _waErr = false; renderWindsGrid();
                if (!bg || _waPaneOpen()) _waLoadOthers(a, key);
            }).catch(e => {
                if (my !== _waReq || key !== _waKey) return;
                console.warn('[winds aloft]', e);
                _waErr = true;
                if (_waCur()) { renderWindsGrid(); return; }       // keep the older table, flagged in the footer
                box.innerHTML = '<div class="sky-no-data" style="padding:20px 0;text-align:center;">⚠️ Winds aloft unavailable<br><button type="button" onclick="ensureWindsGrid(true)" class="wa-retry">Retry</button></div>';
            }).finally(() => { if (_waMainTag === tag) _waMainTag = ''; });
        }
        // The other models, in the background, for the agreement check (and an instant model switch).
        let _waRenderT = 0;
        function _waLoadOthers(a, key) {
            let fromDisk = false;
            WA_MODELS.forEach(m => {
                if (m.id === _waModel) return;
                if (!_waSets[m.id]) { _waFromDisk(key, m.id); if (_waSets[m.id]) fromDisk = true; }
                const s = _waSets[m.id], tag = key + '|' + m.id;
                if (_waPending.has(tag) || (s && Date.now() - s.at < WA_TTL_MS)) return;
                _waPending.add(tag);
                _waFetch(a, m.id).then(d => {
                    if (key !== _waKey) return;
                    _waSets[m.id] = { d, at: Date.now() }; _waDiskPut(key, m.id, d);
                    clearTimeout(_waRenderT);
                    _waRenderT = setTimeout(() => { if (_waCur()) renderWindsGrid(); }, 60);
                }).catch(e => console.warn('[winds aloft] ' + m.id, e)).finally(() => _waPending.delete(tag));
            });
            if (fromDisk) { clearTimeout(_waRenderT); _waRenderT = setTimeout(() => { if (_waCur()) renderWindsGrid(); }, 60); }
        }
        function setWindsModel(id) {
            if (!WA_MODELS.some(m => m.id === id) || id === _waModel) return;
            _waModel = id;
            try { localStorage.setItem('efb_wa_model', id); } catch (e) {}
            _waErr = false;
            ensureWindsGrid();
        }

        function renderWindsGrid() {
            const box = document.getElementById('windsGrid');
            const cur = _waCur(), d = cur && cur.d;
            if (!box || !d || !d.hourly) return;
            setDataAge('windsAge', cur.at, _waModelInfo(_waModel).label + ' model · downloaded ', 60, 180);
            const h = d.hourly, off = (d.utc_offset_seconds || 0) * 1000;
            const elev = _stationElevFt();
            const p2 = n => String(n).padStart(2, '0');
            const nowH = Math.floor(Date.now() / 3600000) * 3600;
            let i0 = h.time.findIndex(t => t >= nowH); if (i0 < 0) i0 = 0;      // data starts 6 h back: first column = this hour
            const cols = [];
            for (let c = 0; c < WA_COLS; c++) { const i = i0 + c * WA_STEP; if (h.time[i] != null) cols.push(i); }
            const spdCls = s => s >= 75 ? 'wa-s75' : s >= 50 ? 'wa-s50' : s >= 25 ? 'wa-s25' : '';
            const altTxt = ft => getAltUnit() === 'm' ? formatAltDisplay(ft, { approx: true }) : (ft >= 18000 ? 'FL' + ft / 100 : ft.toLocaleString('en-US'));
            const frzTxt = ft => getAltUnit() === 'm' ? formatAltDisplay(ft, { approx: true }) : ft.toLocaleString('en-US');
            const arrow = (dir) => `<svg class="wa-arr" viewBox="0 0 14 14" aria-hidden="true"><g transform="translate(7,7) rotate(${dir})"><line x1="0" y1="5" x2="0" y2="-5"/><polygon points="0,-6.5 -2.4,-2.6 2.4,-2.6"/></g></svg>`;
            // the other loaded models, indexed by time, for the agreement check
            const others = WA_MODELS.filter(m => m.id !== _waModel && _waSets[m.id]).map(m => {
                const oh = _waSets[m.id].d.hourly, at = new Map();
                oh.time.forEach((t, j) => at.set(t, j));
                return { h: oh, at };
            });
            const hasRh = WA_HPA.some(p => Array.isArray(h[`relative_humidity_${p}hPa`]));
            let nUnc = 0, nIce = 0;
            let html = '<table class="wa-table"><thead><tr><th class="wa-alt">ALT</th>';
            cols.forEach((i, c) => {
                const t = h.time[i] * 1000;
                html += `<th data-wa-col="${c}" onclick="windsGridHour(${h.time[i]})"><div class="wa-z">${fmtHH(t)}${escHtml(tzSuffix())}</div><div class="wa-l">${c === 0 ? 'NOW' : '+' + (i - i0) + 'h'}</div></th>`;
            });
            html += '</tr></thead><tbody>';
            // freezing level (0 °C) for each time
            html += '<tr class="wa-frz"><th class="wa-alt" title="Freezing level: lowest altitude where the temperature reaches 0 °C">0°C LVL</th>';
            cols.forEach(i => {
                const fz = freezingLevelAt(h, i, elev);
                html += `<td>${fz ? (fz.sfc ? 'SFC' : escHtml(frzTxt(fz.ft))) : '—'}</td>`;
            });
            html += '</tr>';
            WA_ALTS.forEach(ft => {
                html += `<tr><th class="wa-alt">${escHtml(altTxt(ft))}</th>`;
                cols.forEach(i => {
                    const w = windsAloftAt(h, i, ft, elev);
                    if (!w) { html += '<td class="wa-na">—</td>'; return; }
                    // spread = largest vector difference between any two models at this altitude and time
                    const vs = [w];
                    others.forEach(o => { const j = o.at.get(h.time[i]); if (j == null) return; const x = windsAloftAt(o.h, j, ft, elev); if (x) vs.push(x); });
                    let spread = 0;
                    for (let p = 0; p < vs.length; p++) for (let q = p + 1; q < vs.length; q++) spread = Math.max(spread, Math.hypot(vs[p].u - vs[q].u, vs[p].v - vs[q].v));
                    const unc = vs.length >= 2 && spread > WA_SPREAD_KT;
                    if (unc) nUnc++;
                    const wind = w.lv ? '<span class="wa-w">LT VAR</span>' : `${arrow(w.dir)}<span class="wa-w">${String(w.dir).padStart(3, '0')}° ${escHtml(String(windSpeedNum(w.spd)))}</span>`;
                    const icing = w.t != null && w.t <= 0 && w.t > -20;
                    const ice = icing && w.rh != null && w.rh >= WA_ICE_RH;
                    if (ice) nIce++;
                    const tip = [unc ? `Models differ by ${windSpeedNum(spread)} ${windUnitLabel()} (${vs.length} models)` : vs.length >= 2 ? `${vs.length} models agree within ${windSpeedNum(spread)} ${windUnitLabel()}` : '',
                                 ice ? `Icing possible: ${Math.round(w.t)} °C, humidity ${Math.round(w.rh)}%` : ''].filter(Boolean).join(' · ');
                    html += `<td class="${[w.lv ? '' : spdCls(w.spd), unc ? 'wa-unc' : ''].filter(Boolean).join(' ')}"${tip ? ` title="${escHtml(tip)}"` : ''}><div class="wa-cell">${wind}</div>` +
                            `<div class="wa-t${icing ? ' wa-ice' : ''}">${ice ? '<span class="wa-icing" aria-label="icing possible">❄</span>' : ''}${w.t != null ? escHtml(String(tempNum(w.t))) + '°' : '—'}</div></td>`;
                });
                html += '</tr>';
            });
            html += '</tbody></table>';
            const unitTxt = `${escHtml(windUnitLabel())} · ${getTempUnit() === 'f' ? '°F' : '°C'} · direction true · times ${escHtml(tzSuffix().trim())}`;
            const ageMin = Math.round((Date.now() - cur.at) / 60000);
            const fetchedZ = fmtHM(cur.at);
            const nModels = 1 + others.length, info = _waModelInfo(_waModel);
            const models = `<div class="wa-models" role="group" aria-label="Forecast model">` + WA_MODELS.map(m =>
                `<button type="button" class="wa-model-btn${m.id === _waModel ? ' active' : ''}" aria-pressed="${m.id === _waModel}" onclick="setWindsModel('${m.id}')" title="${escHtml(m.name)}">${m.label}</button>`).join('') + '</div>';
            const spreadTxt = `${windSpeedNum(WA_SPREAD_KT)} ${escHtml(windUnitLabel())}`;
            // Auto (best match) blends other models (in the US: HRRR, then GFS), so it is not a fully independent opinion.
            const autoNote = others.length && (_waModel === 'best_match' || _waSets.best_match) ? ' (Auto partly uses the others)' : '';
            const agree = nModels < 2 ? 'Comparing with the other models…'
                : nUnc ? `<span class="wa-unc-key"></span> dashed = the ${nModels} models differ by more than ${spreadTxt} (${nUnc} box${nUnc === 1 ? '' : 'es'}; tap one for details): treat with caution`
                : `All ${nModels} models agree within ${spreadTxt}${autoNote}`;
            const src = `<details class="wa-src"${_waSrcOpen ? ' open' : ''} ontoggle="_waSrcOpen = this.open"><summary>Sources &amp; method</summary><ul>
                <li><b>Data:</b> computer-model forecasts from national weather services, delivered by Open-Meteo (open-meteo.com). Showing: <b>${escHtml(info.name)}</b>, downloaded ${fetchedZ}, refreshed every 30 min. Pick another model above to compare.</li>
                <li><b>Method:</b> each model gives wind, temperature and humidity at standard pressure levels (1000–150 hPa) and the height of each level. Values are interpolated to each altitude above sea level; wind is averaged as a vector so directions stay correct. Directions are true, rounded to 10°.</li>
                <li><b>0°C LVL:</b> lowest altitude where the temperature reaches 0 °C (SFC = at or below 0 °C at the airport). <b>❄</b> = 0 to −20 °C with humidity of ${WA_ICE_RH}% or more: a moist layer where icing is possible. A rough guide, not an icing forecast.</li>
                <li><b>Why other apps can show different numbers:</b> they may use another model or an older model run (check how long ago theirs was issued), a different time, or the nearest forecast point instead of this airport. Low altitudes (below about 6,000 ft), mountains and valleys differ most. The dashed boxes show where the models here disagree.</li>
                <li>Not an official FAA or National Weather Service product. <b>Advisory only:</b> check an official briefing before flight.</li></ul></details>`;
            const keepX = box.querySelector('.wa-scroll')?.scrollLeft || 0;   // keep the user's place on re-render
            box.innerHTML = `${models}<div class="wa-model-name">${escHtml(info.name)}</div><div class="wa-nav"><button type="button" class="wa-nav-btn" onclick="windsGridScroll(-1)" aria-label="Earlier times">‹</button>
                <span class="wa-nav-lbl">Swipe the table or tap ‹ › for other times</span>
                <button type="button" class="wa-nav-btn" onclick="windsGridScroll(1)" aria-label="Later times">›</button></div>
                <div class="wa-frame"><div class="wa-scroll" onscroll="_windsGridEdges()">${html}</div></div>
                <div class="wa-foot">${unitTxt}<br><b>${escHtml(info.label)}</b> model via Open-Meteo · updated ${fetchedZ} · ${agree}${hasRh ? ` · ❄ icing possible${nIce ? '' : ' (none in this table)'}` : ''}<br>— = below the lowest level or within 1,500 ft of the field · tap a time for the hour detail${_waErr ? ` · <span style="color:var(--warn)">update failed, showing data from ${ageMin} min ago</span>` : ''}${src}</div>`;
            const sc = box.querySelector('.wa-scroll');
            if (sc) sc.scrollLeft = keepX;
            // Hover text doesn't exist on a phone: a tap on a box with a model comparison shows it.
            box.querySelectorAll('td[title]').forEach(td => { td.onclick = () => { if (typeof showToast === 'function') showToast(td.title); }; });
            _windsGridEdges();                          // now (layout is readable right away) …
            requestAnimationFrame(_windsGridEdges);     // … and once more after the first paint
            _waRefreshViews();
        }

        // ‹ › buttons: scroll the time columns by one screenful (the altitude column stays put).
        function windsGridScroll(dir) {
            const sc = document.querySelector('#windsGrid .wa-scroll');
            if (!sc) return;
            const alt = sc.querySelector('th.wa-alt')?.offsetWidth || 0;
            sc.scrollBy({ left: dir * Math.max(80, sc.clientWidth - alt - 20), behavior: 'smooth' });
        }
        // Grey out ‹ or › at the ends and show a fade on the side that has more columns.
        function _windsGridEdges() {
            const sc = document.querySelector('#windsGrid .wa-scroll');
            if (!sc) return;
            const atL = sc.scrollLeft <= 2, atR = sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 2;
            const [l, r] = document.querySelectorAll('#windsGrid .wa-nav-btn');
            if (l) l.disabled = atL;
            if (r) r.disabled = atR;
            const nav = document.querySelector('#windsGrid .wa-nav');
            if (nav) nav.style.display = (atL && atR) ? 'none' : '';   // everything fits: no arrows needed
            const fr = sc.parentElement;
            fr.classList.toggle('wa-more-l', !atL);
            fr.classList.toggle('wa-more-r', !atR);
        }

        // Column tap → the existing hour-detail sheet for that time (needs the 24H trend data).
        function windsGridHour(unixSec) {
            const h = (typeof meteoDataCache !== 'undefined') ? meteoDataCache : null;
            if (!h || typeof meteoIndexAt !== 'function') return;
            showWindsAloftModal(meteoIndexAt(h, unixSec * 1000));
        }
    
        function storeMetarForTrend(icao, metar) {
            try {
                const key = `metar_history_${icao}`;
                let history = JSON.parse(localStorage.getItem(key)) || [];
                
                // Store timestamp + key values
                const record = {
                    ts: Date.now(),
                    ceil: getCeilingFt(metar.clouds) ?? (metarSky(metar).st === 'none' ? null : 99999),
                    vis: visToSM(metar.visibility?.value, metar.units?.visibility) ?? 10,
                    windSpd: windToKt(metar.wind_speed?.value, metar.units?.wind_speed) || 0,
                    alt: (() => {
                        const v = metar.altimeter?.value;
                        if (!v) return 1013;
                        return v < 200 ? Math.round(v * 33.8639) : v; // always store hPa
                    })()
                };
                
                history.unshift(record);
                
                // Keep last 24 hours only
                const dayAgo = Date.now() - 86400000;
                history = history.filter(h => h.ts > dayAgo).slice(0, 50);
                
                localStorage.setItem(key, JSON.stringify(history));
            } catch(e) {
                console.error('[Trend] Storage error:', e);
            }
        }

        // Better / worse / steady for one value against an earlier one (same rules as before 5.29.0).
        function _trendOf(param, cur, prev) {
            if (cur == null || prev == null || !isFinite(cur) || !isFinite(prev)) return null;
            const th = { ceil: 500, vis: 1, windSpd: 5, alt: 2 }[param];
            if (th == null) return null;
            const up = cur > prev + th, down = cur < prev - th;
            if (param === 'windSpd') return down ? 'improving' : up ? 'worsening' : 'steady';   // less wind = better
            return up ? 'improving' : down ? 'worsening' : 'steady';                             // higher ceiling / vis / pressure = better
        }
        // The same values from a real METAR in obsHistory (/api/obs-history), in the units storeMetarForTrend uses.
        function _obsTrendVal(o, param) {
            if (!o) return null;
            if (param === 'ceil') return o.ceilFt != null ? Number(o.ceilFt) : 99999;
            if (param === 'vis') return o.visSM != null ? Math.min(10, Number(o.visSM)) : null;
            if (param === 'windSpd') return o.wspd != null ? Number(o.wspd) : null;
            if (param === 'alt') { const a = Number(o.altim); return !isFinite(a) || !a ? null : a < 100 ? Math.round(a * 33.8639) : a; }
            return null;
        }
        // 5.29.0: compare with the METAR about 1 h (else 3 h) before this one, from the real METAR history when it has
        // loaded (works on the first visit); otherwise the device's own history (needs a visit 1 or 3 h ago).
        // Returns {trend, mins} or null.
        function metarTrend(icao, param, cur, obsMs) {
            if (cur == null) return null;   // not reported: no better or worse
            const ref = isFinite(obsMs) ? obsMs : Date.now();
            const hist = (obsHistory && obsHistory.length && obsHistoryIcao === String(icao || '').toUpperCase()) ? obsHistory : null;   // never another airport's history
            if (hist) {
                for (const [lo, hi] of [[45, 80], [160, 200]]) {
                    let hit = null;
                    for (const o of hist) { const m = (ref - o.ms) / 60000; if (m >= lo && m <= hi) hit = o; }   // latest in the window
                    const v = _obsTrendVal(hit, param);
                    if (v != null) { const t = _trendOf(param, cur, v); if (t) return { trend: t, mins: Math.round((ref - hit.ms) / 60000) }; }
                }
            }
            const t = analyzeTrend(icao, param, cur);
            return t ? { trend: t, mins: null } : null;
        }

        function analyzeTrend(icao, param, currentValue) {
            try {
                const key = `metar_history_${icao}`;
                const history = JSON.parse(localStorage.getItem(key)) || [];
                
                if (history.length < 2) return null; // Not enough data
                
                // Find readings from ~1h and ~3h ago
                const now = Date.now();
                const oneHourAgo = history.find(h => now - h.ts >= 3300000 && now - h.ts <= 4200000); // 55-70min
                const threeHoursAgo = history.find(h => now - h.ts >= 10200000 && now - h.ts <= 11400000); // 170-190min
                
                const compareValue = oneHourAgo?.[param] ?? threeHoursAgo?.[param];
                if (compareValue == null) return null;   // 0 kt wind is a real value
                
                // Determine trend based on parameter type
                let improving = false;
                let threshold = 0;
                
                if (param === 'ceil') {
                    // Higher ceiling = better
                    threshold = 500; // 500ft change
                    improving = currentValue > compareValue + threshold;
                    const worsening = currentValue < compareValue - threshold;
                    if (improving) return 'improving';
                    if (worsening) return 'worsening';
                } else if (param === 'vis') {
                    // Higher visibility = better
                    threshold = 1; // 1 statute mile
                    improving = currentValue > compareValue + threshold;
                    const worsening = currentValue < compareValue - threshold;
                    if (improving) return 'improving';
                    if (worsening) return 'worsening';
                } else if (param === 'windSpd') {
                    // Lower wind = better
                    threshold = 5; // 5 knots
                    improving = currentValue < compareValue - threshold;
                    const worsening = currentValue > compareValue + threshold;
                    if (improving) return 'improving';
                    if (worsening) return 'worsening';
                } else if (param === 'alt') {
                    // Rising pressure = improving (fair weather); falling = worsening
                    threshold = 2; // 2 hPa
                    improving = currentValue > compareValue + threshold;
                    const worsening = currentValue < compareValue - threshold;
                    if (improving) return 'improving';
                    if (worsening) return 'worsening';
                }
                
                return 'steady';
                
            } catch(e) {
                console.error('[Trend] Analysis error:', e);
                return null;
            }
        }

        function getTrendBadge(trend) {
            if (!trend) return '';
            
            const icons = {
                improving: '↗',
                worsening: '↘',
                steady: '→'
            };
            
            const labels = {
                improving: 'Better',
                worsening: 'Worse',
                steady: 'Steady'
            };
            
            return `<span class="trend-badge trend-${trend}">${icons[trend]} ${labels[trend]}</span>`;
        }
    
        // ================================================================
        // 16b. METAR RENDERING
        // ================================================================
         // ── Phone "raw first" METAR (5.14.0): one row of the numbers pilots scan, written as the METAR gives them ──
         function _metarObsMs(d) { const t = Date.parse(d && d.time && d.time.dt); return isFinite(t) ? t : NaN; }
         function _metarKeyTrends(d) {
            const out = {};
            try {
                const icao = String(d.station || document.getElementById('icao')?.value || '').toUpperCase(), ms = _metarObsMs(d);
                const a = d.altimeter?.value;
                const vals = {
                    windSpd: windToKt(d.wind_speed?.value, d.units?.wind_speed) || 0,
                    vis: visToSM(d.visibility?.value, d.units?.visibility) ?? 10,
                    ceil: getCeilingFt(d.clouds) ?? (metarSky(d).st === 'none' ? null : 99999),
                    alt: a ? (a < 200 ? Math.round(a * 33.8639) : a) : null
                };
                Object.keys(vals).forEach(k => { if (vals[k] != null) out[k] = metarTrend(icao, k, vals[k], ms); });
            } catch (e) {}
            return out;
         }
         function renderMetarKeyRow(d) {
            const rows = ['metarKeyRow', 'metarKeyRow2'].map(id => document.getElementById(id)).filter(Boolean);
            const badges = ['metarCatBadge', 'metarCatBadge2'].map(id => document.getElementById(id)).filter(Boolean);
            const p2 = n => String(Math.abs(Math.round(n))).padStart(2, '0');
            const tmp = n => n == null ? '//' : (n < 0 ? 'M' : '') + p2(n);
            const w = metarWind(d), wind = w ? _windShort(w).replace('calm', 'Calm') : '--';   // in the chosen unit; a report in m/s showed its bare number here
            const vu = (d.units?.visibility || 'sm').toLowerCase(), vv = d.visibility?.value;
            const vis = vv == null ? '--' : vu === 'm' ? (vv >= 9999 ? '9999' : String(vv)) : vu === 'km' ? (vv >= 10 ? '10km+' : vv + 'km') : (vv >= 10 ? '10SM' : vv + 'SM');
            const c = d.clouds?.find(l => ['BKN', 'OVC', 'VV'].includes(l.type));
            const ceil = c ? c.type + (c.altitude == null ? '///' : String(c.altitude).padStart(3, '0')) : metarSky(d).st === 'none' ? '--' : 'none';
            const t = d.temperature?.value, td = d.dewpoint?.value;
            const tt = t == null ? '--' : tmp(t) + '/' + tmp(td);
            const a = d.altimeter?.value, au = (d.units?.altimeter || '').toLowerCase();
            const alt = a == null ? '--' : (au === 'inhg' || a < 100) ? 'A' + Math.round(a * 100) : 'Q' + Math.round(a);
            const tr = _metarKeyTrends(d);
            const cells = [['Wind', wind, tr.windSpd], ['Vis', vis, tr.vis], ['Ceil', ceil, tr.ceil], ['T/Td', tt, null], ['Alt', alt, tr.alt]];
            rows.forEach(row => {
                row.replaceChildren(...cells.map(([k, v, t]) => {
                    const cell = document.createElement('div'); cell.className = 'mk-cell';
                    const l = document.createElement('div'); l.className = 'mk-l'; l.textContent = k;
                    // 5.29.0: better / worse than the METAR about 1 h (or 3 h) before, without opening Decoded view
                    if (t && t.trend !== 'steady') {
                        const a = document.createElement('span');
                        const better = t.trend === 'improving', ago = t.mins ? (t.mins >= 120 ? Math.round(t.mins / 60) + ' h' : '1 h') : '1–3 h';
                        a.className = 'mk-tr ' + (better ? 'mk-tr-better' : 'mk-tr-worse');
                        a.textContent = better ? ' ↗' : ' ↘';
                        a.title = (better ? 'Better' : 'Worse') + ' than ' + ago + ' ago';
                        a.setAttribute('aria-label', a.title);
                        l.append(a);
                    }
                    const val = document.createElement('div'); val.className = 'mk-v'; val.textContent = v;
                    cell.append(l, val); return cell;
                }));
            });
            const rules = ['VFR', 'MVFR', 'IFR', 'LIFR'].includes(d.flight_rules) ? d.flight_rules : '';
            badges.forEach(b => { b.textContent = rules; b.className = 'metar-cat-badge' + (rules ? ' cat-' + rules.toLowerCase() : ''); });
         }
         // Wide screens (≥1000px): the forecast chart is always shown (5.27.0). On its side METAR and TAF share one page and the
         // decoded cards stay behind their button (5.68.0); upright (12.9-inch iPad) METAR keeps its two columns with the cards open.
         // The saved fold choice is kept for narrower screens.
         const _wideMq = window.matchMedia ? window.matchMedia('(min-width: 1000px)') : null;
         const _pairMq = window.matchMedia ? window.matchMedia('(min-width: 1000px) and (orientation: landscape)') : null;
         const _isWide = () => !!(_wideMq && _wideMq.matches);
         const wxPair = () => !!(_pairMq && _pairMq.matches);   // METAR and TAF side by side
         function _applyMetarDecoded() {
            let open = false; try { open = localStorage.getItem('efb_metar_decoded') === '1'; } catch (e) {}
            open = open || (_isWide() && !wxPair());
            ['tab-metar', 'weather-metar-pane'].forEach(id => document.getElementById(id)?.classList.toggle('decoded-open', open));
            document.querySelectorAll('.metar-decode-toggle').forEach(b => b.setAttribute('aria-expanded', open ? 'true' : 'false'));
         }
         function toggleMetarDecoded() {
            let open = false; try { open = localStorage.getItem('efb_metar_decoded') === '1'; } catch (e) {}
            try { localStorage.setItem('efb_metar_decoded', open ? '0' : '1'); } catch (e) {}
            _applyMetarDecoded();
            if (typeof spellTell === 'function') spellTell('decoded', !open);
         }
         _applyMetarDecoded();
         // TAF "raw first" on phones (5.14.1): forecast chart folded behind "Decoded view" (efb_taf_decoded).
         function _applyTafDecoded() {
            let open = false; try { open = localStorage.getItem('efb_taf_decoded') === '1'; } catch (e) {}
            open = open || _isWide();
            ['tab-taf', 'weather-taf-pane'].forEach(id => document.getElementById(id)?.classList.toggle('decoded-open', open));
            document.querySelectorAll('.taf-decode-toggle').forEach(b => b.setAttribute('aria-expanded', open ? 'true' : 'false'));
         }
         function toggleTafDecoded() {
            let open = false; try { open = localStorage.getItem('efb_taf_decoded') === '1'; } catch (e) {}
            try { localStorage.setItem('efb_taf_decoded', open ? '0' : '1'); } catch (e) {}
            _applyTafDecoded();
         }
         _applyTafDecoded();
         [_wideMq, _pairMq].forEach(q => { if (!q) return; const turned = () => { _applyMetarDecoded(); _applyTafDecoded(); if (q === _pairMq) wxPairSync(); };
             if (q.addEventListener) q.addEventListener('change', turned); else if (q.addListener) q.addListener(turned); });   // addListener: Safari before 14

         // ── Startup aircraft (5.16.0). List: public/aircraft/list.js (window.LAUNCH_AIRCRAFT).
         //    Modes (efb_launch_mode): 'one' = efb_launch_aircraft every launch; 'rotate' = shuffle the picks in
         //    efb_launch_picks; 'all' = any aircraft at random. The launch screen (inline script in index.html)
         //    shows efb_launch_next when it is allowed: after each launch we choose the next one and download it
         //    in the background, so the launch never waits for an image. Thumbnails load only when the section opens. ──
         let _laFilter = 'all';
         const _laList = () => Array.isArray(window.LAUNCH_AIRCRAFT) ? window.LAUNCH_AIRCRAFT.filter(a => a && a.id && a.src) : [];
         const _laName = a => a ? `${a.airline ? a.airline + ' ' : ''}${a.type || a.name || a.id}${a.livery ? ' · ' + a.livery : ''}` : '';
         function _laGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
         function _laState() {
            const list = _laList(), ids = new Set(list.map(a => a.id));
            const def = window.LAUNCH_DEFAULTS || {};
            let one = _laGet('efb_launch_aircraft');
            let mode = _laGet('efb_launch_mode');
            // No choice saved yet: 5.15 "Random each launch" = Surprise me; an aircraft picked before = One; else LAUNCH_DEFAULTS
            if (mode !== 'one' && mode !== 'rotate' && mode !== 'all' && mode !== 'favs') mode = one === 'random' ? 'all' : ids.has(one) ? 'one' : (def.mode || 'one');
            if (!ids.has(one)) one = list.length ? list[0].id : null;
            const raw = _laGet('efb_launch_picks');
            let picks = [];
            if (raw == null) picks = list.filter(a => !def.shuffleAirline || (a.airline === def.shuffleAirline && !a.special)).map(a => a.id);   // default shuffle set
            else { try { picks = JSON.parse(raw); } catch (e) {} }
            picks = Array.isArray(picks) ? picks.filter(id => ids.has(id)) : [];
            return { list, mode, one, picks };
         }
         function _laPool(st) {
            const byId = id => st.list.find(a => a.id === id);
            const pool = st.mode === 'all' ? st.list : st.mode === 'rotate' ? st.picks.map(byId) : st.mode === 'favs' ? _acFavs(st.list).map(byId) : [byId(st.one)];
            return pool.filter(Boolean).length ? pool.filter(Boolean) : st.list.slice(0, 1);
         }
         // Choose the aircraft for the NEXT launch (not the one just shown, when there is a choice) and download it now.
         function prepareNextLaunchAircraft() {
            const pool = _laPool(_laState());
            if (!pool.length) return null;
            const choices = pool.length > 1 ? pool.filter(a => a.id !== window.__launchAircraft) : pool;
            const next = choices[Math.floor(Math.random() * choices.length)];
            try { localStorage.setItem('efb_launch_next', next.id); } catch (e) {}
            try { const im = new Image(); im.decoding = 'async'; im.src = next.src; } catch (e) {}   // the service worker keeps it
            return next.id;
         }
         // ── Shared by the Startup Aircraft and Runway pickers (5.20.0): group by airline or aircraft type, ★ favourites.
         //    efb_ac_group (airline|type|maker), efb_ac_favs (ids). The type group comes from each aircraft's `type`
         //    (A350-1000 → Airbus A350, 787-10 → Boeing 787) or an optional `family` field in list.js, so new uploads sort themselves.
         const AC_GROUPS = [['airline', 'Airline'], ['type', 'Type'], ['maker', 'Maker']];
         function _acGroupBy() { const g = _laGet('efb_ac_group'); return AC_GROUPS.some(x => x[0] === g) ? g : 'airline'; }
         // Manufacturer (5.24.0): `maker` in list.js, else worked out from the type (A350 → Airbus, 787 → Boeing).
         function _acMaker(a) {
            if (a.maker) return String(a.maker);
            const t = String(a.type || '').trim();
            return /^A\s?\d{3}/i.test(t) ? 'Airbus' : /^7[0-9]7/.test(t) ? 'Boeing' : 'Other';
         }
         function _acFamily(a) {
            if (a.family) return String(a.family);
            const t = String(a.type || '').trim(), A = t.match(/^A\s?(\d{3})/i), B = t.match(/^(7[0-9]7)/), M = t.match(/^([A-Z]{1,3}-\d{1,3})/i);
            if (A) return 'Airbus A' + A[1];
            if (B) return 'Boeing ' + B[1];
            if (M) return M[1].toUpperCase();   // F-16V → F-16, C-130H → C-130
            return t.split(/[-\s]/)[0] || 'Other';
         }
         // special: true in aircraft/list.js = special livery or aircraft from any airline, carrier or air force:
         // grouped together as "Special" (after the airlines) when grouping by airline; by type they sit with their type.
         const AC_SPECIAL = 'Special';
         function _acKey(a, by) { return by === 'type' ? _acFamily(a) : by === 'maker' ? _acMaker(a) : a.special ? AC_SPECIAL : (a.airline || 'Other'); }
         function _acKeys(list, by) {
            const k = [...new Set(list.map(a => _acKey(a, by)))];
            if (by === 'type') return k.sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
            if (by === 'maker') return k.filter(x => x !== 'Other').sort((x, y) => x.localeCompare(y)).concat(k.includes('Other') ? ['Other'] : []);
            return k.filter(x => x !== AC_SPECIAL).concat(k.includes(AC_SPECIAL) ? [AC_SPECIAL] : []);
         }
         function _acFavs(list) {
            const ids = new Set((list || _laList()).map(a => a.id));
            let f = []; try { f = JSON.parse(_laGet('efb_ac_favs') || '[]'); } catch (e) {}
            return Array.isArray(f) ? f.filter(id => ids.has(id)) : [];
         }
         function toggleAcFav(id) {
            const list = _laList(); if (!list.some(a => a.id === id)) return;
            const f = _acFavs(list);
            syncPref('efb_ac_favs', f.includes(id) ? f.filter(x => x !== id) : f.concat(id));
            renderLaunchAircraftPicker();
            if (typeof renderRunwayPicker === 'function') renderRunwayPicker();
            prepareNextLaunchAircraft();
         }
         function setAcGroup(by) {
            if (!AC_GROUPS.some(x => x[0] === by)) return;
            syncPref('efb_ac_group', by);
            _laFilter = 'all'; if (typeof _rwFilter !== 'undefined') _rwFilter = 'all';
            renderLaunchAircraftPicker();
            if (typeof renderRunwayPicker === 'function') renderRunwayPicker();
         }
         // Group-by toggle + filter chips. extra = [[filterKey, label, count]] shown first (✓ Picked, ★ Favorites).
         function _acChipsHtml(list, filter, onFilter, extra) {
            const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            const by = _acGroupBy(), keys = _acKeys(list, by);
            const chip = (f, label, n) => `<button type="button" class="la-chip${filter === f ? ' on' : ''}" data-f="${esc(f)}" onclick="${onFilter}(this.dataset.f)">${esc(label)}<b>${n}</b></button>`;
            const open = !!_acGrpOpen[onFilter], inGrp = keys.includes(filter), byName = (AC_GROUPS.find(x => x[0] === by) || [, 'Group'])[1];
            const more = `<button type="button" class="la-more${inGrp ? ' on' : ''}" data-p="${esc(onFilter)}" aria-expanded="${open}" onclick="_acToggleGroups(this.dataset.p)">${esc(inGrp ? filter : byName + 's')}<b>${inGrp ? list.filter(a => _acKey(a, by) === filter).length : keys.length}</b><i aria-hidden="true">▾</i></button>`;
            const q = _acQ[onFilter] || '';
            return `<div class="la-search-wrap"><input type="search" class="la-search" data-p="${esc(onFilter)}" value="${esc(q)}" placeholder="Search aircraft (name, type, livery)" aria-label="Search aircraft" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" oninput="_acSearch(this)"></div>`
                + `<div class="la-by"><span class="la-lbl">Group by</span><span class="la-by-seg" role="radiogroup">${AC_GROUPS.map(([v, t]) => `<button type="button" class="${by === v ? 'on' : ''}" role="radio" aria-checked="${by === v}" data-by="${v}" onclick="setAcGroup(this.dataset.by)">${t}</button>`).join('')}</span></div>`
                + `<div class="la-chips">${(extra || []).map(e => chip(e[0], e[1], e[2])).join('')}${chip('all', 'All', list.length)}${more}</div>`
                + `<div class="la-grp-panel"${open ? '' : ' hidden'}>${keys.map(k => chip(k, k, list.filter(a => _acKey(a, by) === k).length)).join('')}</div>`;
         }
         // 5.24.0: the airline / type / maker chips sit in a panel behind one button (they ran far off to the right).
         // Open state per picker survives re-renders; choosing a group closes it.
         const _acGrpOpen = {};
         function _acToggleGroups(p) { _acGrpOpen[p] = !_acGrpOpen[p]; const b = document.querySelector(`.la-more[data-p="${p}"]`); if (!b) return;
            b.setAttribute('aria-expanded', String(_acGrpOpen[p])); const pn = b.closest('.la-chips').nextElementSibling; if (pn) pn.hidden = !_acGrpOpen[p]; }
         // Search by name (every word must match airline, type, livery or family; spaces and dashes ignored): filters the cards already on screen (no re-render, so typing keeps focus);
         // re-applied after every render. One query per picker, kept while the page is open.
         const _acQ = {};
         const _acNorm = v => String(v || '').toLowerCase().replace(/[\s\-_]+/g, '');
         function _acHay(a) { return _acNorm([a.airline, a.type, a.name, a.livery, a.id, _acFamily(a), _acMaker(a), a.special ? 'special' : ''].join(' ')); }
         function _acSearch(inp) { _acQ[inp.dataset.p] = inp.value; _acApplySearch(inp.closest('.la-pick-box') || inp.parentNode.parentNode); }
         function _acApplySearch(box) {
            const inp = box && box.querySelector('.la-search'); if (!inp) return;
            const words = inp.value.toLowerCase().split(/\s+/).map(_acNorm).filter(Boolean), q = words.length, grid = box.querySelector('.la-grid'); if (!grid) return;
            let n = 0;
            grid.querySelectorAll('.la-cell').forEach(c => { const hit = !q || words.every(w => c.dataset.q.includes(w)); c.hidden = !hit; if (hit) n++; });
            grid.querySelectorAll('.la-grp').forEach(g => { const l = g.nextElementSibling; const any = !l || !q || [...l.querySelectorAll('.la-cell')].some(c => !c.hidden); g.hidden = !any; if (l) l.hidden = !any; });
            let none = grid.querySelector('.la-nomatch');
            if (q && !n && grid.querySelector('.la-cell')) { if (!none) { none = document.createElement('div'); none.className = 'la-empty la-nomatch'; grid.appendChild(none); } none.textContent = `No aircraft match “${inp.value.trim()}”${box.querySelector('.la-chip.on:not([data-f="all"])') ? ' in this filter. Try All.' : '.'}`; }
            else if (none) none.remove();
         }
         // Which aircraft a filter shows; and the filter reset when its group no longer exists.
         function _acFilterList(list, filter, sets) {
            if (filter === 'all') return list;
            if (sets && sets[filter]) return list.filter(a => sets[filter].includes(a.id));
            const by = _acGroupBy(); return list.filter(a => _acKey(a, by) === filter);
         }
         function _acValidFilter(list, filter, specials) {
            if (filter === 'all' || (specials || []).includes(filter)) return filter;
            return _acKeys(list, _acGroupBy()).includes(filter) ? filter : 'all';
         }
         // Card with a ★ button beside it (the card itself selects; the star only favourites).
         function _acCell(a, cardHtml, favs) {
            const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            const on = favs.includes(a.id);
            return `<div class="la-cell" data-q="${esc(_acHay(a))}">${cardHtml}<button type="button" class="la-star${on ? ' on' : ''}" aria-pressed="${on}" aria-label="${on ? 'Remove from' : 'Add to'} favorites: ${esc(_laName(a))}" data-id="${esc(a.id)}" onclick="toggleAcFav(this.dataset.id)">${on ? '★' : '☆'}</button></div>`;
         }
         // Grouped grid (filter 'all') or a flat one.
         function _acGridHtml(list, shown, filter, cellFn, groupSuffix) {
            const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            if (filter !== 'all') return shown.length ? `<div class="la-list">${shown.map(cellFn).join('')}</div>` : '';
            const by = _acGroupBy();
            return _acKeys(list, by).map(k => { const items = shown.filter(a => _acKey(a, by) === k); return `<div class="la-grp">${esc(k)}<span>${items.length} aircraft${groupSuffix ? groupSuffix(items) : ''}</span></div><div class="la-list">${items.map(cellFn).join('')}</div>`; }).join('');
         }

         // Admin → Aircraft (5.29.0): hidden ids from /api/access get_config. Saved on the device so the next launch screen
         // already leaves them out; the pickers and the runway scene update now.
         function applyAdminHiddenAircraft(ids) {
            const list = (Array.isArray(ids) ? ids : []).filter(x => typeof x === 'string').sort();
            let prev = '[]';
            try { prev = localStorage.getItem('efb_hidden_aircraft') || '[]'; } catch (e) {}
            if (prev === JSON.stringify(list)) return;
            try { if (list.length) localStorage.setItem('efb_hidden_aircraft', JSON.stringify(list)); else localStorage.removeItem('efb_hidden_aircraft'); } catch (e) {}
            if (typeof window.applyHiddenAircraft === 'function') window.applyHiddenAircraft(list);
            try { renderLaunchAircraftPicker(); } catch (e) {}
            try { if (typeof renderRunwayPicker === 'function') renderRunwayPicker(); } catch (e) {}
         }
         function renderLaunchAircraftPicker() {
            const row = document.getElementById('launchAircraftRow'), box = document.getElementById('launchAircraftList');
            if (!row || !box) return;
            const st = _laState(), favs = _acFavs(st.list);
            row.hidden = st.list.length === 0;
            if (row.hidden) return;
            const curEl = document.getElementById('launchAircraftCur');
            if (curEl) curEl.textContent = st.mode === 'all' ? `Any of ${st.list.length} · random`
                : st.mode === 'rotate' ? (st.picks.length ? `Shuffling ${st.picks.length} aircraft` : 'Pick aircraft to shuffle')
                : st.mode === 'favs' ? (favs.length ? `Shuffling ${favs.length} favorite${favs.length === 1 ? '' : 's'}` : 'Star aircraft to shuffle')
                : _laName(st.list.find(a => a.id === st.one));
            const fold = document.getElementById('launchAircraftFold');
            if (fold && !fold.open) return;   // pictures load only once the section is opened
            const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            if (_laFilter === 'picked' && st.mode !== 'rotate') _laFilter = 'all';
            _laFilter = _acValidFilter(st.list, _laFilter, ['picked', 'favs']);
            const segBtn = (m, t, s) => `<button type="button" class="la-mode${st.mode === m ? ' on' : ''}" role="radio" aria-checked="${st.mode === m}" data-mode="${m}" onclick="setLaunchMode(this.dataset.mode)"><b>${t}</b><small>${s}</small></button>`;
            const multi = st.mode === 'rotate' || st.mode === 'favs';
            const card = a => {
                const on = st.mode === 'rotate' ? st.picks.includes(a.id) : st.mode === 'favs' ? favs.includes(a.id) : st.mode === 'one' && st.one === a.id;
                const mark = multi ? `<span class="la-ck" aria-hidden="true">${on ? '✓' : ''}</span>` : st.mode === 'one' ? '<span class="la-rd" aria-hidden="true"></span>' : '';
                return _acCell(a, `<button type="button" class="la-card${on ? ' sel' : ''}" role="${multi ? 'checkbox' : 'radio'}" aria-checked="${on}"${st.mode === 'all' ? ' aria-disabled="true" tabindex="-1"' : ''} data-id="${esc(a.id)}" onclick="pickLaunchAircraft(this.dataset.id)">`
                    + `${mark}<img src="${esc(a.thumb || a.src)}" alt="" decoding="async" onerror="this.style.visibility='hidden'">`
                    + `<span class="la-air">${a.special ? '✨ ' : ''}${esc(a.airline || '')}</span><span class="la-type">${esc(a.type || a.name || a.id)}</span>${a.livery ? `<span class="la-liv">${esc(a.livery)}</span>` : ''}</button>`, favs);
            };
            const shown = _acFilterList(st.list, _laFilter, { picked: st.picks, favs });
            const grid = _acGridHtml(st.list, shown, _laFilter, card, st.mode === 'rotate' ? items => ` · ${items.filter(a => st.picks.includes(a.id)).length} picked` : null)
                || `<div class="la-empty">${_laFilter === 'favs' ? 'No favorites yet: tap ☆ on any aircraft.' : 'No aircraft picked yet.'}</div>`;
            const note = st.mode === 'all' ? `Every launch shows one of all ${st.list.length} aircraft at random, including new ones as they are added.`
                : st.mode === 'rotate' ? `Tap aircraft to add or remove them. Each launch shows one of your picks at random. ${st.picks.length} picked.`
                : st.mode === 'favs' ? `Each launch shows one of your ★ favorites at random (${favs.length}). Tap an aircraft or its ☆ to add or remove it; favorites are shared with the runway scene.`
                : 'Tap an aircraft to use it on every launch. ☆ adds it to your favorites.';
            box.innerHTML = `<div class="la-modes la-modes4" role="radiogroup" aria-label="On each launch">${segBtn('one', 'One', 'same every time')}${segBtn('rotate', 'Shuffle picks', 'one of yours')}${segBtn('favs', '★ Favorites', `${favs.length} starred`)}${segBtn('all', 'Surprise me', 'any aircraft')}</div>`
                + _acChipsHtml(st.list, _laFilter, 'setLaunchFilter', [...(st.mode === 'rotate' ? [['picked', '✓ Picked', st.picks.length]] : []), ['favs', '★ Favorites', favs.length]])
                + `<div class="la-grid${st.mode === 'all' ? ' la-dim' : ''}">${grid}</div><div class="la-note">${note}</div>`;
            box.classList.add('la-pick-box'); _acApplySearch(box);
         }
         function setLaunchMode(m) {
            if (m !== 'one' && m !== 'rotate' && m !== 'all' && m !== 'favs') return;
            const st = _laState();
            if (m === 'rotate' && !st.picks.length && st.one) syncPref('efb_launch_picks', [st.one]);   // start the shuffle from the current aircraft
            if (m === 'one' && _laGet('efb_launch_aircraft') === 'random' && st.one) syncPref('efb_launch_aircraft', st.one);
            syncPref('efb_launch_mode', m);
            renderLaunchAircraftPicker();
            prepareNextLaunchAircraft();
         }
         function setLaunchFilter(f) { _laFilter = String(f || 'all'); _acGrpOpen.setLaunchFilter = false; renderLaunchAircraftPicker(); }
         function pickLaunchAircraft(id) {
            const st = _laState();
            const a = st.list.find(x => x.id === id);
            if (!a || st.mode === 'all') return;
            if (st.mode === 'favs') { toggleAcFav(id); return; }
            if (st.mode === 'rotate') {
                const picks = st.picks.includes(id) ? st.picks.filter(x => x !== id) : st.picks.concat(id);
                syncPref('efb_launch_picks', picks);
            } else {
                syncPref('efb_launch_aircraft', id);
                if (typeof showToast === 'function') showToast('Startup aircraft: ' + _laName(a));
            }
            renderLaunchAircraftPicker();
            prepareNextLaunchAircraft();
         }
         renderLaunchAircraftPicker();
         document.getElementById('launchAircraftFold')?.addEventListener('toggle', renderLaunchAircraftPicker);
         // After this launch: line up (and download) the next one, once the app has settled.
         window.addEventListener('load', () => setTimeout(prepareNextLaunchAircraft, 3000));

         // ── Runway scene (5.17.0): a runway along the bottom of the screen in every theme; now and then an aircraft
         //    from public/aircraft/list.js lands or takes off. Settings: efb_runway (off|calm|busy|rush|refresh, default calm),
         //    efb_runway_ops (both|land|takeoff), efb_runway_mode (all|picks) + efb_runway_picks. Never runs in Cockpit Night
         //    (night vision), with Reduce Motion, while the launch screen shows or while the app is in the background. ──
         let _rwTimer = null, _rwLast = 0, _rwBusy = false, _rwLastId = null, _rwFilter = 'all';
         let _rwDeck = [], _rwDeckKey = '';   // shuffled ids: every aircraft in the pool shows once before any repeats (5.34.0)
         const RW_RUSH_S = 30;   // Rush: a movement starts about every 30 s (start to start, ±15 %)
         const _rwReduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
         function _rwState() {
            const list = _laList(), ids = new Set(list.map(a => a.id));
            let activity = _laGet('efb_runway'); if (!['off', 'calm', 'busy', 'rush', 'refresh'].includes(activity)) activity = 'calm';
            let ops = _laGet('efb_runway_ops'); if (!['both', 'land', 'takeoff'].includes(ops)) ops = 'both';
            let mode = _laGet('efb_runway_mode'); if (mode !== 'picks' && mode !== 'favs') mode = 'all';
            const raw = _laGet('efb_runway_picks');
            let picks = []; if (raw == null) picks = list.map(a => a.id); else { try { picks = JSON.parse(raw); } catch (e) {} }
            picks = Array.isArray(picks) ? picks.filter(id => ids.has(id)) : [];
            return { list, activity, ops, mode, picks };
         }
         function _rwBlocked() {
            if (document.body.classList.contains('cockpit-dark')) return 'cockpit';
            if (_rwReduced()) return 'motion';
            return null;
         }
         function _rwOn(st) { return st.activity !== 'off' && !_rwBlocked() && st.list.length > 0; }
         function runwayApply() {
            const st = _rwState(), on = _rwOn(st);
            let sc = document.querySelector('body > .rw-scene');
            if (on && !sc) {
                sc = document.createElement('div'); sc.className = 'rw-scene'; sc.setAttribute('aria-hidden', 'true');
                sc.innerHTML = '<div class="rw-strip"></div>';
                document.body.appendChild(sc);
            } else if (!on && sc && !_rwBusy) sc.remove();
            document.body.classList.toggle('rw-on', on);
            if (typeof runwayDecor === 'function') runwayDecor();
            _rwSchedule();
            renderRunwayPicker();
            if (window.NY && NY.rwSync) NY.rwSync();
         }
         function _rwSchedule() {
            clearTimeout(_rwTimer); _rwTimer = null;
            const st = _rwState();
            if (!_rwOn(st) || st.activity === 'refresh' || document.hidden) return;
            let a, b;
            if (st.activity === 'rush') {   // scheduled after the last movement ends: subtract its flight time (≥ 4 s gap)
                const since = _rwLast ? (Date.now() - _rwLast) / 1000 : 0;
                [a, b] = [Math.max(4, RW_RUSH_S * 0.85 - since), Math.max(4, RW_RUSH_S * 1.15 - since)];
            } else [a, b] = st.activity === 'busy' ? [35, 55] : [70, 130];
            _rwTimer = setTimeout(() => runwayMovement(), (a + Math.random() * (b - a)) * 1000);
         }
         function _rwPool(st) {
            const favs = _acFavs(st.list);
            return st.mode === 'picks' && st.picks.length ? st.list.filter(a => st.picks.includes(a.id)) : st.mode === 'favs' && favs.length ? st.list.filter(a => favs.includes(a.id)) : st.list;
         }
         // Deal from a shuffled deck of the pool; a new deck when it runs out or the pool changes (never the same aircraft twice in a row).
         function _rwNextAircraft(pool) {
            const key = pool.map(a => a.id).join(',');
            if (key !== _rwDeckKey) { _rwDeck = []; _rwDeckKey = key; }
            if (!_rwDeck.length) {
                _rwDeck = pool.map(a => a.id);
                for (let i = _rwDeck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [_rwDeck[i], _rwDeck[j]] = [_rwDeck[j], _rwDeck[i]]; }
                if (_rwDeck.length > 1 && _rwDeck[_rwDeck.length - 1] === _rwLastId) _rwDeck.unshift(_rwDeck.pop());
            }
            const id = _rwDeck.pop();
            _rwLastId = id;   // so the next reshuffle never starts with this one (also set by runwayMovement)
            return pool.find(a => a.id === id) || pool[0];
         }
         const _rwSplash = () => { const el = document.getElementById('launchScreen'); return !!el && el.style.display !== 'none'; };   // hidden, not removed, after launch
         function runwayOnRefresh() {
            const st = _rwState();
            if (!_rwOn(st) || Date.now() - _rwLast < 20000) return;
            setTimeout(() => runwayMovement(), _rwSplash() ? 5000 : 1500);
         }
         // Fraction of the image height that is empty below the wheels (0 when it can't be read).
         const _rwGapCache = new Map();
         function _rwWheelGap(img) {
            if (_rwGapCache.has(img.src)) return _rwGapCache.get(img.src);
            let g = 0;
            try {
                const nw = img.naturalWidth, nh = img.naturalHeight, cw = Math.min(nw, 320), ch = Math.max(1, Math.round(nh * cw / nw));
                const c = document.createElement('canvas'); c.width = cw; c.height = ch;
                const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, cw, ch);
                const d = x.getImageData(0, 0, cw, ch).data;
                let row = ch - 1;
                for (; row > 0; row--) { let n = 0; for (let i = 0; i < cw; i++) if (d[(row * cw + i) * 4 + 3] > 60) n++; if (n >= 2) break; }
                g = Math.max(0, Math.min(0.45, (ch - 1 - row) / ch));
            } catch (e) { g = 0; }
            _rwGapCache.set(img.src, g);
            return g;
         }
         // Keyframes for one movement, sampled from smooth curves (no joins where the speed jumps).
         // Plane nose points right; negative rotate = nose up. y: 0 = wheels on the runway, negative = up.
         function _rwPath(kind, W, w, gap, windy) {
            const N = 90, out = [];
            const ss = v => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };   // smoothstep
            const hermite = (u, p0, m0, p1, m1) => { const u2 = u * u, u3 = u2 * u; return (2*u3 - 3*u2 + 1) * p0 + (u3 - 2*u2 + u) * m0 + (-2*u3 + 3*u2) * p1 + (u3 - u2) * m1; };
            // Horizontal: integrate a smooth speed profile, then scale so the key point lands where we want it.
            const integrate = (speed, tKey, xStart, xKey) => {
                const xs = [0]; let acc = 0;
                for (let i = 1; i <= N; i++) { const t0 = (i - 1) / N, t1 = i / N; acc += (speed(t0) + speed(t1)) / 2 / N; xs.push(acc); }
                const keyAcc = xs[Math.round(tKey * N)], k = (xKey - xStart) / keyAcc;
                return xs.map(v => xStart + v * k);
            };
            let xs, ys, rs, touchX = 0;
            if (kind === 'land') {
                const tT = 0.34, H = 58, uf = 0.62;   // touchdown at 34% of the time; flare starts 62% of the way down the approach
                // Speed: steady on approach, then brakes smoothly to a fast taxi and rolls off the right edge
                // (the path ends as the tail clears the edge; touchdown lands at ~30–40% of the width).
                xs = integrate(t => t <= tT ? 1 : 0.45 + 0.55 * (1 - ss((t - tT) / 0.55)), 1, -w * 1.05, W + 2);   // x = the plane's left edge: ends as the tail clears the edge
                touchX = xs[Math.round(tT * N)];
                ys = [], rs = [];
                for (let i = 0; i <= N; i++) {
                    const t = i / N, u = t / tT;
                    let y = 0;
                    if (u < uf) y = -H * (1 - u);                                   // straight glide
                    else if (u < 1) y = -H * hermite((u - uf) / (1 - uf), 1 - uf, -(1 - uf), 0, -0.04 * (1 - uf));   // flare: sink rate eases to almost nothing
                    // gusty wind: a little bobbing on the approach, smoothing out before the flare
                    if (windy) { const fade = 1 - ss((u - 0.45) / 0.4); y += (windy === 2 ? 3.5 : 1.8) * Math.sin(t * 47) * Math.sin(t * 13 + 1) * fade; }
                    ys.push(y);
                    // pitch: slight nose up on approach, more in the flare, nose gear lowers gently after touchdown
                    rs.push((t <= tT ? -1.5 - 2.5 * ss((u - uf) / (1 - uf)) : -4 * (1 - ss((t - tT) / 0.09)))
                        + (windy && t < tT ? (windy === 2 ? 1.6 : 0.8) * Math.sin(t * 31 + 2) * (1 - ss((u - 0.45) / 0.4)) : 0));
                }
            } else {
                const tR = 0.62, tL = 0.67;   // rotate, then lift off; the path ends just past the right edge
                xs = integrate(t => 0.3 + 0.7 * ss(t / 0.75), 1, -w * 1.05, W + 2);
                ys = [], rs = [];
                for (let i = 0; i <= N; i++) {
                    const t = i / N, c = Math.max(0, (t - tL) / (1 - tL));
                    ys.push(-95 * (c * c * 0.55 + c * 0.45) * ss(c * 4));   // climb starts gently, then steepens
                    rs.push(-9 * ss((t - tR) / 0.08) + 1.5 * ss((t - 0.9) / 0.1));
                }
            }
            for (let i = 0; i <= N; i++) {
                const t = i / N;
                out.push({ offset: t, transform: `translate(${xs[i].toFixed(1)}px, ${(ys[i] + gap).toFixed(1)}px) rotate(${rs[i].toFixed(2)}deg)` });   // no fading: it flies in from the left edge and out past the right
            }
            out.touchX = touchX; out.tTouch = kind === 'land' ? 0.34 : 0; out.xAt = t => xs[Math.max(0, Math.min(N, Math.round(t * N)))]; out.tLift = 0.67;
            return out;
         }
         // One landing or takeoff. kind: 'land' | 'takeoff' (default from Settings). preview: play even if the scene is off.
         async function runwayMovement(kind, preview) {
            const st = _rwState();
            if (_rwBusy) return false;
            if (!preview && (!_rwOn(st) || document.hidden)) return false;
            if (_rwBlocked() || !st.list.length) return false;
            if (_rwSplash()) { setTimeout(() => runwayMovement(kind, preview), 2500); return false; }
            const ac = _rwNextAircraft(_rwPool(st));
            if (!kind) kind = st.ops === 'both' ? (Math.random() < 0.5 ? 'land' : 'takeoff') : st.ops;
            _rwBusy = true; _rwLast = Date.now(); _rwLastId = ac.id;
            let sc = document.querySelector('body > .rw-scene'), temp = false;
            if (!sc) { sc = document.createElement('div'); sc.className = 'rw-scene rw-temp'; sc.setAttribute('aria-hidden', 'true'); sc.innerHTML = '<div class="rw-strip"></div>'; document.body.appendChild(sc); temp = true; }
            const img = new Image();
            img.className = 'rw-plane'; img.alt = ''; img.decoding = 'async'; img.dataset.kind = kind; img.dataset.id = ac.id;
            img.src = ac.src;
            const done = () => { img.remove(); if (temp || !_rwOn(_rwState())) { if (!document.querySelector('.rw-plane')) sc.remove(); } _rwBusy = false; _rwSchedule(); };
            try { await Promise.race([img.decode(), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 6000))]); }
            catch (e) { done(); return false; }   // image not ready: skip this one rather than pop in late
            sc.appendChild(img);
            const W = window.innerWidth, r = img.getBoundingClientRect(), w = r.width || 84, h = r.height || w / 3;
            // Wheels on the runway: the images have empty space under the gear (it differs per aircraft), so find the
            // lowest solid row once per image and move the plane down by that much.
            const gap = _rwWheelGap(img) * h;
            img.style.transformOrigin = `60% ${Math.round(h - gap)}px`;   // pitch around the main gear
            const dur = Math.min(18000, 8000 + W * 5);
            const wxc = (typeof _wxPreview !== 'undefined' && _wxPreview) || (typeof _wxCond !== 'undefined' && _wxCond) || null;
            const frames = _rwPath(kind, W, w, gap, wxc ? wxc.wind : 0);
            if (kind === 'land') setTimeout(() => {   // tyre smoke at touchdown
                if (!img.isConnected) return;
                const p = document.createElement('span'); p.className = 'rw-puff'; p.style.left = Math.round(frames.touchX + w * 0.58) + 'px';
                sc.appendChild(p); setTimeout(() => p.remove(), 1200);
            }, dur * frames.tTouch);
            // New Year theme: a tiny firework over the runway ~0.4 s after touchdown / ~0.8 s after liftoff (NY decides whether it shows)
            { const tF = kind === 'land' ? frames.tTouch + 400 / dur : frames.tLift + 800 / dur;
              setTimeout(() => { if (img.isConnected && window.NY && NY.rwEvent) NY.rwEvent(kind, frames.xAt(tF) + w * 0.5); }, dur * tF); }
            const anim = img.animate(frames, { duration: dur, fill: 'forwards' });
            anim.onfinish = done; anim.oncancel = done;
            return true;
         }
         function renderRunwayPicker() {
            const row = document.getElementById('runwayRow'), box = document.getElementById('runwayBody');
            if (!row || !box) return;
            const st = _rwState(), blocked = _rwBlocked();
            row.hidden = st.list.length === 0;
            const ACT = { off: 'Off', calm: 'Calm', busy: 'Busy', rush: 'Rush', refresh: 'On refresh' };
            const cur = document.getElementById('runwayCur');
            if (cur) cur.textContent = st.activity === 'off' ? 'Off'
                : blocked === 'cockpit' ? 'Off in Cockpit Night' : blocked === 'motion' ? 'Off (Reduce Motion)'
                : `${ACT[st.activity]} · ${st.mode === 'all' ? 'all aircraft' : st.mode === 'favs' ? _acFavs(st.list).length + ' favorites' : st.picks.length + ' picked'}`;
            const fold = document.getElementById('runwayFold');
            if (fold && !fold.open) return;
            const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            const seg = (name, val, items) => `<div class="la-modes rw-seg" role="radiogroup">${items.map(([v, t, s]) => `<button type="button" class="la-mode${val === v ? ' on' : ''}" role="radio" aria-checked="${val === v}" data-k="${name}" data-v="${v}" onclick="setRunwayPref(this.dataset.k, this.dataset.v)"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</button>`).join('')}</div>`;
            let html = '';
            if (blocked) html += `<div class="rw-blocked">${blocked === 'cockpit' ? 'The runway scene is off in Cockpit Night to protect night vision.' : 'Your device has Reduce Motion on, so the runway scene is off.'}</div>`;
            html += '<div class="la-lbl">How often</div>' + seg('efb_runway', st.activity, [['off', 'Off'], ['calm', 'Calm', '~1–2 min'], ['busy', 'Busy', '~45 s'], ['rush', 'Rush', '~30 s'], ['refresh', 'Refresh', 'when you refresh']]);
            html += '<div class="la-lbl">Movements</div>' + seg('efb_runway_ops', st.ops, [['both', 'Both'], ['land', 'Landings'], ['takeoff', 'Takeoffs']]);
            const tower = _laGet('efb_runway_tower') === 'on' ? 'on' : 'off';
            html += '<div class="la-lbl">Tower &amp; windsock</div>' + `<div class="la-modes rw-seg" role="radiogroup">${[['off', 'Off'], ['on', 'Show', 'sock shows the METAR wind']].map(([v, t, sub]) => `<button type="button" class="la-mode${tower === v ? ' on' : ''}" role="radio" aria-checked="${tower === v}" data-v="${v}" onclick="setRunwayTower(this.dataset.v)"><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;
            const favs = _acFavs(st.list);
            html += '<div class="la-lbl">Aircraft</div>' + seg('efb_runway_mode', st.mode, [['all', 'All aircraft', `${st.list.length}, random`], ['favs', '★ Favorites', `${favs.length} starred`], ['picks', 'My picks', `${st.picks.length} ticked`]]);
            if (st.mode !== 'all') {
                _rwFilter = _acValidFilter(st.list, _rwFilter, ['favs']);
                html += `<div style="margin-top:10px">${_acChipsHtml(st.list, _rwFilter, '_rwSetFilter', [['favs', '★ Favorites', favs.length]])}</div>`;
                const shown = _acFilterList(st.list, _rwFilter, { favs });
                const sel = st.mode === 'favs' ? favs : st.picks;
                const cell = a => { const on = sel.includes(a.id); return _acCell(a, `<button type="button" class="la-card${on ? ' sel' : ''}" role="checkbox" aria-checked="${on}" data-id="${esc(a.id)}" onclick="${st.mode === 'favs' ? 'toggleAcFav' : 'toggleRunwayPick'}(this.dataset.id)"><span class="la-ck" aria-hidden="true">${on ? '✓' : ''}</span><img src="${esc(a.thumb || a.src)}" alt="" decoding="async" onerror="this.style.visibility='hidden'"><span class="la-air">${a.special ? '✨ ' : ''}${esc(a.airline || '')}</span><span class="la-type">${esc(a.type || a.id)}</span>${a.livery ? `<span class="la-liv">${esc(a.livery)}</span>` : ''}</button>`, favs); };
                html += `<div class="la-grid rw-list">${_acGridHtml(st.list, shown, _rwFilter, cell) || `<div class="la-empty">${_rwFilter === 'favs' ? 'No favorites yet: tap ☆ on any aircraft.' : 'Nothing here.'}</div>`}</div>`;
                if (!sel.length) html += `<div class="la-note">${st.mode === 'favs' ? 'No favorites yet: all aircraft fly until you star some.' : 'Nothing ticked: all aircraft fly until you tick some.'}</div>`;
                else if (st.mode === 'favs') html += '<div class="la-note">Favorites are shared with Startup Aircraft.</div>';
            }
            html += `<button type="button" class="rw-watch" onclick="runwayMovement(null, true)"${blocked ? ' disabled' : ''}>▶ Watch one now</button>`;
            box.innerHTML = html;
            box.classList.add('la-pick-box'); _acApplySearch(box);
         }
         function _rwSetFilter(f) { _rwFilter = String(f || 'all'); _acGrpOpen._rwSetFilter = false; renderRunwayPicker(); }
         function setRunwayPref(k, v) {
            if (!['efb_runway', 'efb_runway_ops', 'efb_runway_mode'].includes(k)) return;
            syncPref(k, v);
            runwayApply();
         }
         function toggleRunwayPick(id) {
            const st = _rwState();
            if (!st.list.some(a => a.id === id)) return;
            syncPref('efb_runway_picks', st.picks.includes(id) ? st.picks.filter(x => x !== id) : st.picks.concat(id));
            renderRunwayPicker();
         }
         document.getElementById('runwayFold')?.addEventListener('toggle', renderRunwayPicker);
         document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(_rwTimer); _rwTimer = null; } else _rwSchedule(); });
         try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', runwayApply); } catch (e) {}
         // Theme changes (Cockpit Night turns it off) come in as body class changes.
         { let lastCockpit = null; new MutationObserver(() => { const c = document.body.classList.contains('cockpit-dark'); if (c !== lastCockpit) { lastCockpit = c; runwayApply(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] }); }
         runwayApply();

         // ── Live weather effects (5.19.0): rain, snow, thunderstorms, fog and wind from the loaded airport's METAR, drawn on one
         //    canvas over the app. Setting efb_wx_fx (on|off, default off since 5.20.0). Paused in the Christmas theme (it has its own snow),
         //    in Cockpit Night, with Reduce Motion and while the app is in the background. Also drives the runway windsock and
         //    a little turbulence on landings in gusty wind. ──
         // var, not let: the runway block above (runwayApply → runwayDecor, runwayMovement) reads these while core.js is still loading
         var _wxCond = null, _wxPreview = null, _wxPrevTimer = null, _wxRaf = 0, _wxCv = null, _wxParts = [], _wxLastT = 0, _wxFlash = 0, _wxNextFlash = 0;
         // METAR text → what to show. Only the weather groups of the observation count (not RMK / TEMPO / BECMG trends).
         function wxParseMetar(raw, wind) {
            const c = { rain: 0, snow: 0, storm: 0, fog: 0, wind: 0, spd: 0, gust: 0, words: [] };
            let toks = String(raw || '').toUpperCase().split(/\s+/);
            const cut = toks.findIndex(t => /^(RMK|TEMPO|BECMG|NOSIG|BLU|WHT|GRN|YLO\d?|AMB|RED)$/.test(t)); if (cut >= 0) toks = toks.slice(0, cut);
            const ti = toks.findIndex(t => /^\d{6}Z$/.test(t)); if (ti >= 0) toks = toks.slice(ti + 1);
            const WX = /^(\+|-|VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)*(DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS)*$/;
            for (const t of toks) {
                if (t.length < 2 || !WX.test(t) || !/(TS|DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|DU|SA|HZ)/.test(t)) continue;
                const vc = t.startsWith('VC'), lvl = t.startsWith('+') ? 3 : t.startsWith('-') ? 1 : 2;
                if (/TS/.test(t)) c.storm = Math.max(c.storm, vc ? 1 : 2);
                if (vc) continue;
                if (/(RA|UP|PL|GR|GS|IC)/.test(t)) c.rain = Math.max(c.rain, lvl);
                else if (/DZ/.test(t)) c.rain = Math.max(c.rain, 1);
                if (/(SN|SG)/.test(t)) c.snow = Math.max(c.snow, lvl);
                if (/FG/.test(t) && !/(MI|BC|PR)FG/.test(t)) c.fog = 2; else if (/(FG|BR|HZ|FU|DU|SA)/.test(t)) c.fog = Math.max(c.fog, 1);
            }
            c.spd = Math.round(+(wind && wind.spd) || 0); c.gust = Math.round(+(wind && wind.gust) || 0);
            c.wind = (c.gust >= 25 || c.spd >= 20) ? 2 : (c.gust >= 18 || c.spd >= 12) ? 1 : 0;
            const I = ['', 'Light ', '', 'Heavy '];
            if (c.storm === 2) c.words.push('Thunderstorm'); else if (c.storm === 1) c.words.push('Storm nearby');
            if (c.snow) c.words.push(I[c.snow] + 'snow'); if (c.rain) c.words.push(I[c.rain] + 'rain');
            if (c.fog) c.words.push(c.fog === 2 ? 'Fog' : 'Mist / haze');
            if (c.wind) c.words.push(`wind ${c.spd}${c.gust ? 'G' + c.gust : ''} kt`);
            c.words = c.words.map((w, i) => i ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1));
            return c;
         }
         const _wxAny = c => !!c && (c.rain || c.snow || c.storm || c.fog || c.wind);
         function _wxBlocked() {
            if (document.body.classList.contains('cockpit-dark')) return 'cockpit';
            if (_rwReduced()) return 'motion';
            if (document.body.classList.contains('theme-christmas')) return 'christmas';
            if (document.body.classList.contains('theme-newyear') && window.NY && window.NY.confettiOn()) return 'newyear';   // only while its confetti is on
            return null;
         }
         function _wxActive() {   // what to draw right now (a preview wins), or null
            const b = _wxBlocked();
            if (b === 'cockpit' || b === 'motion') return null;
            if (_wxPreview) return _wxPreview;
            if (b || _laGet('efb_wx_fx') !== 'on') return null;   // off unless turned on (default off since 5.20.0)
            return _wxAny(_wxCond) ? _wxCond : null;
         }
         function wxSetFromMetar(d) {
            if (!d || !d.raw) return;
            _wxCond = wxParseMetar(d.raw, typeof currentWind !== 'undefined' ? currentWind : null);
            _wxCond.icao = String(d.station || document.getElementById('icao')?.value || '').toUpperCase();
            wxApply(); runwayDecor();
         }
         function wxPreview(kind) {
            const P = { rain: { rain: 2 }, snow: { snow: 2, spd: 6 }, storm: { storm: 2, rain: 3, wind: 2, spd: 22, gust: 34 }, fog: { fog: 2 }, wind: { wind: 2, spd: 24, gust: 36 } };
            if (!P[kind]) return;
            _wxPreview = Object.assign({ rain: 0, snow: 0, storm: 0, fog: 0, wind: 0, spd: 0, gust: 0, preview: kind }, P[kind]);
            clearTimeout(_wxPrevTimer); _wxPrevTimer = setTimeout(() => { _wxPreview = null; wxApply(); runwayDecor(); }, 8000);
            wxApply(); runwayDecor();
         }
         function wxApply() {
            const c = _wxActive();
            let fog = document.querySelector('body > .wx-fog');
            if (c && c.fog) { if (!fog) { fog = document.createElement('div'); fog.className = 'wx-fog'; fog.setAttribute('aria-hidden', 'true'); document.body.appendChild(fog); } fog.dataset.lvl = c.fog; }
            else if (fog) fog.remove();
            const moving = c && (c.rain || c.snow || c.storm || c.wind);
            if (!moving || document.hidden) {
                cancelAnimationFrame(_wxRaf); _wxRaf = 0;
                if (!moving && _wxCv) { _wxCv.remove(); _wxCv = null; _wxParts = []; }
            } else {
                if (!_wxCv) { _wxCv = document.createElement('canvas'); _wxCv.className = 'wx-fx'; _wxCv.setAttribute('aria-hidden', 'true'); document.body.appendChild(_wxCv); }
                _wxSeed(c);
                if (!_wxRaf) { _wxLastT = 0; _wxRaf = requestAnimationFrame(_wxFrame); }
            }
            renderWxPicker();
         }
         // Rain falls straight down; snow drifts left with the wind (the planes land into it).
         function _wxSeed(c) {
            const W = innerWidth, H = innerHeight, area = Math.min(2.5, (W * H) / (390 * 844));
            const key = [c.rain, c.snow, c.storm, c.wind, W, H].join();
            if (_wxCv.dataset.key === key) return;
            _wxCv.dataset.key = key;
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            _wxCv.width = Math.round(W * dpr); _wxCv.height = Math.round(H * dpr);
            _wxCv.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
            const parts = [], R = Math.random;   // rain falls straight down (no slant)
            const rainN = Math.round([0, 45, 100, 170][c.rain] * area), snowN = Math.round([0, 35, 70, 120][c.snow] * area);
            // Wind streaks only in dry wind: with rain, snow or a storm just the precipitation shows (the windsock still shows the wind)
            const windN = c.wind && !c.rain && !c.snow && !c.storm ? Math.round((c.wind === 2 ? 22 : 11) * Math.min(area, 1.6)) : 0;
            for (let i = 0; i < rainN; i++) { const v = 650 + R() * 350; parts.push({ k: 'r', x: R() * W, y: R() * H, v, vx: 0, l: 9 + R() * 10, a: 0.18 + R() * 0.22 }); }
            for (let i = 0; i < snowN; i++) parts.push({ k: 's', x: R() * W, y: R() * H, v: 30 + R() * 45, vx: -c.spd * 2.2 - R() * 10, r: 1 + R() * 2.2, ph: R() * 6.3, a: 0.5 + R() * 0.4 });
            for (let i = 0; i < windN; i++) parts.push({ k: 'w', x: R() * W, y: H * (0.1 + R() * 0.8), v: 420 + R() * 380 + c.spd * 8, l: 50 + R() * 110, a: 0.16 + R() * 0.2, ph: R() * 6.3 });
            _wxParts = parts;
            _wxNextFlash = performance.now() + 2500 + R() * 6000;
         }
         function _wxFrame(now) {
            _wxRaf = 0;
            const c = _wxActive();
            if (!c || !_wxCv || document.hidden) return;
            const dt = _wxLastT ? Math.min(0.05, (now - _wxLastT) / 1000) : 0.016; _wxLastT = now;
            const W = innerWidth, H = innerHeight, g = _wxCv.getContext('2d');
            if (_wxCv.width !== Math.round(W * Math.min(2, window.devicePixelRatio || 1))) { delete _wxCv.dataset.key; _wxSeed(c); }
            g.clearRect(0, 0, W, H);
            g.lineCap = 'round';
            for (const p of _wxParts) {
                if (p.k === 'r') {
                    p.y += p.v * dt; p.x += p.vx * dt;
                    if (p.y > H + 20) { p.y = -20 - Math.random() * 60; p.x = Math.random() * W; }
                    if (p.x < -40) p.x += W + 80;
                    const k = p.l / p.v;
                    g.strokeStyle = `rgba(185,205,235,${p.a})`; g.lineWidth = 1;
                    g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * k, p.y - p.v * k); g.stroke();
                } else if (p.k === 's') {
                    p.ph += dt * 1.6; p.y += p.v * dt; p.x += (p.vx + Math.sin(p.ph) * 14) * dt;
                    if (p.y > H + 6) { p.y = -6; p.x = Math.random() * (W + 100); }
                    if (p.x < -10) p.x += W + 20;
                    g.fillStyle = `rgba(255,255,255,${p.a})`; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill();
                } else {
                    p.ph += dt * 3; p.x -= p.v * dt;
                    if (p.x + p.l < 0) { p.x = W + Math.random() * 200; p.y = H * (0.1 + Math.random() * 0.8); }
                    const y = p.y + Math.sin(p.ph) * 3;
                    const gr = g.createLinearGradient(p.x, 0, p.x + p.l, 0);
                    gr.addColorStop(0, 'rgba(220,230,240,0)'); gr.addColorStop(0.3, `rgba(220,230,240,${p.a})`); gr.addColorStop(1, 'rgba(220,230,240,0)');
                    g.strokeStyle = gr; g.lineWidth = 1.4; g.beginPath(); g.moveTo(p.x, y); g.lineTo(p.x + p.l, y + Math.sin(p.ph + 1) * 2); g.stroke();
                }
            }
            if (c.storm) {   // lightning: a soft, brief brightening now and then (no strobe)
                if (now > _wxNextFlash) { _wxFlash = c.storm === 2 ? 0.13 : 0.06; _wxNextFlash = now + 7000 + Math.random() * 11000; }
                if (_wxFlash > 0.003) { g.fillStyle = `rgba(225,232,255,${_wxFlash})`; g.fillRect(0, 0, W, H); _wxFlash *= Math.pow(0.02, dt); }
            }
            _wxRaf = requestAnimationFrame(_wxFrame);
         }
         function renderWxPicker() {
            const row = document.getElementById('wxRow'), box = document.getElementById('wxBody');
            if (!row || !box) return;
            const on = _laGet('efb_wx_fx') === 'on', b = _wxBlocked(), c = _wxCond;
            const cur = document.getElementById('wxCur');
            const now = c && _wxAny(c) ? c.words.join(' · ') : c ? 'Nothing to show' : '';
            if (cur) cur.textContent = !on ? 'Off' : b === 'christmas' ? 'Paused (Christmas)' : b === 'newyear' ? 'Paused (New Year)' : b === 'cockpit' ? 'Off in Cockpit Night' : b === 'motion' ? 'Off (Reduce Motion)' : (now || 'On');
            const fold = document.getElementById('wxFold');
            if (fold && !fold.open) return;
            const esc = v => String(v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
            let html = `<div class="la-modes rw-seg" role="radiogroup">${[['on', 'On', 'from the METAR'], ['off', 'Off']].map(([v, t, sub]) => `<button type="button" class="la-mode${(on ? 'on' : 'off') === v ? ' on' : ''}" role="radio" aria-checked="${(on ? 'on' : 'off') === v}" data-v="${v}" onclick="setWxPref(this.dataset.v)"><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;
            html += `<div class="wx-now">${c ? `<b>${esc(c.icao || 'This airport')}</b> now: ${esc(_wxAny(c) ? c.words.join(' · ') : 'clear enough, light wind: nothing to show')}` : 'Load an airport to see its weather here.'}</div>`;
            if (b) html += `<div class="rw-blocked">${b === 'christmas' ? 'The Christmas theme has its own snow, so live weather is paused. Pick another theme to see it.' : b === 'newyear' ? 'The New Year theme has its own confetti, so live weather is paused. Turn confetti off or pick another theme to see it.' : b === 'cockpit' ? 'Live weather is off in Cockpit Night to protect night vision.' : 'Your device has Reduce Motion on, so live weather is off.'}</div>`;
            const dis = b === 'cockpit' || b === 'motion' ? ' disabled' : '';
            html += `<div class="la-lbl">Try it (8 seconds)</div><div class="wx-try">${[['rain', '🌧️ Rain'], ['snow', '🌨️ Snow'], ['storm', '⛈️ Storm'], ['fog', '🌫️ Fog'], ['wind', '💨 Wind']].map(([k, t]) => `<button type="button" class="wx-try-btn${_wxPreview && _wxPreview.preview === k ? ' on' : ''}" data-k="${k}" onclick="wxPreview(this.dataset.k)"${dis}>${t}</button>`).join('')}</div>`;
            box.innerHTML = html;
         }
         function setWxPref(v) { if (v !== 'on' && v !== 'off') return; syncPref('efb_wx_fx', v); wxApply(); }
         document.getElementById('wxFold')?.addEventListener('toggle', renderWxPicker);
         document.getElementById('tzFold')?.addEventListener('toggle', renderTimeZonePicker);
         document.getElementById('warnPopFold')?.addEventListener('toggle', renderWarnPopPicker);
         try { renderWarnPopPicker(); } catch (e) {}
         try { renderTimeZonePicker(); } catch (e) {}
         document.addEventListener('visibilitychange', wxApply);
         window.addEventListener('ny-opts', wxApply);   // New Year confetti switched on/off: live weather pauses / resumes
         window.addEventListener('resize', () => { if (_wxCv) { delete _wxCv.dataset.key; wxApply(); } });
         try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', wxApply); } catch (e) {}
         { let last = ''; new MutationObserver(() => { const k = ['cockpit-dark', 'theme-christmas', 'theme-newyear'].map(x => document.body.classList.contains(x)).join(); if (k !== last) { last = k; wxApply(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] }); }
         wxApply();

         // Runway extras: control tower (efb_runway_tower on|off, default off) + windsock showing the METAR wind.
         function _rwTowerSvg() { return '<svg viewBox="0 0 40 80" aria-hidden="true"><line class="t-ant" x1="20" y1="3" x2="20" y2="14"/><circle class="t-bcn" cx="20" cy="3" r="2.2"/><path class="t-roof" d="M9 14h22l3 4H6z"/><path class="t-glass" d="M6 18h28l-3 12H9z"/><path class="t-mull" d="M13.5 18.5l1 11M20 18.5v11M26.5 18.5l-1 11"/><path class="t-body" d="M9 30h22l-2 4H11z"/><path class="t-body" d="M14 34h12l2 46H12z"/><path class="t-win" d="M18.5 44h3v3h-3zM18.5 56h3v3h-3z"/></svg>'; }   // functions (hoisted): runwayDecor can run while core.js is still loading
         // Windsock: 5 tapering bands (orange / white), each a group nested in the previous one and
         // turning about its own joint, so the sock can fill band by band (see _rwSockAngles).
         function _rwSockSvg() {
            const L = 4.4, h = x => 2.5 + 3.5 * (x - 16) / 22;   // band length; height tapers 6 → 2.5
            let inner = '';
            for (let i = 4; i >= 0; i--) {
               const x0 = 38 - i * L, x1 = x0 - L, a = h(x0) / 2, b = h(x1) / 2;
               inner = `<g class="s-seg" style="transform-origin:${x0}px 6.5px"><path class="${i % 2 ? 's-b' : 's-a'}" d="M${x0} ${(6.5 - a).toFixed(2)}V${(6.5 + a).toFixed(2)}L${x1.toFixed(1)} ${(6.5 + b).toFixed(2)}V${(6.5 - b).toFixed(2)}Z"/>${inner}</g>`;
            }
            return `<svg viewBox="0 0 44 34" aria-hidden="true"><line class="s-pole" x1="38" y1="4" x2="38" y2="34"/><g class="s-flap">${inner}</g></svg>`;
         }
         function runwayDecor() {
            const sc = document.querySelector('body > .rw-scene');
            const st = _rwState(), want = !!sc && _laGet('efb_runway_tower') === 'on';
            let tw = sc && sc.querySelector('.rw-tower'), sk = sc && sc.querySelector('.rw-sock');
            if (!want) { tw?.remove(); sk?.remove(); return; }
            if (!tw) { tw = document.createElement('div'); tw.className = 'rw-tower'; tw.innerHTML = _rwTowerSvg(); sc.insertBefore(tw, sc.firstChild); }
            if (!sk) { sk = document.createElement('div'); sk.className = 'rw-sock'; sk.innerHTML = _rwSockSvg(); sc.insertBefore(sk, sc.firstChild); }
            const c = _wxPreview || _wxCond, spd = c ? c.spd : 0, gust = c ? c.gust : 0;
            // Like a real sock: 5 bands, each fills with about 3 kt more wind (3 kt: the first band
            // stands out, 15 kt: straight out); the bands not yet filled droop, limp in calm air.
            sk.dataset.flap = spd < 3 ? 'none' : (gust >= 20 || spd >= 20) ? 'fast' : 'slow';
            sk.dataset.bands = String(Math.min(5, Math.floor(spd / 3)));
            const steady = _rwSockAngles(spd), gusty = _rwSockAngles(Math.max(gust, spd));
            _rwSockPose(sk, steady);
            // Gusts (METAR G group): every few seconds the sock fills to the gust strength, then sags back
            clearInterval(sk._gt); clearTimeout(sk._gt2); sk.dataset.gusting = '0';   // a refresh mid-gust starts from the steady pose
            const gusts = gust > spd && Math.floor(Math.min(gust, 15) / 3) > Math.floor(Math.min(spd, 15) / 3) && !_rwReduced();
            sk.dataset.gust = gusts ? '1' : '0';
            if (gusts) sk._gt = setInterval(() => {
                if (!sk.isConnected) { clearInterval(sk._gt); return; }
                _rwSockPose(sk, gusty); sk.dataset.gusting = '1';
                sk._gt2 = setTimeout(() => { _rwSockPose(sk, steady); sk.dataset.gusting = '0'; }, 1700);
            }, 6500);
            sk.title = c ? `Wind ${spd}${gust ? 'G' + gust : ''} kt` : '';
         }
         // Droop of each band (degrees below horizontal, pole end first) for a wind speed in kt.
         function _rwSockAngles(spd) {
            spd = Math.max(0, Number(spd) || 0);
            const n = Math.min(5, spd / 3), full = Math.floor(n);
            const droop = spd >= 3 ? 28 : 82 - 54 * (spd / 3);   // hanging limp → the usual tail droop
            return [0, 1, 2, 3, 4].map(i => i < full ? 0 : i === full ? droop * (1 - (n - full)) : Math.min(88, droop + (i - full) * 6));
         }
         // Each band is a group inside the one before it, so it turns relative to the previous band.
         function _rwSockPose(sk, abs) {
            sk.querySelectorAll('.s-seg').forEach((g, i) => { g.style.transform = `rotate(${-(abs[i] - (i ? abs[i - 1] : 0)).toFixed(1)}deg)`; });
         }
         function setRunwayTower(v) { if (v !== 'on' && v !== 'off') return; syncPref('efb_runway_tower', v); runwayDecor(); renderRunwayPicker(); }

         // App name (iPad / desktop top-left): back to the home tab (Dashboard when it's on, otherwise METAR), scrolled to the top.
         function goHome() {
            const dash = document.getElementById('toggleMultiDashboard')?.checked;
            setTab(dash ? 'dashboard' : 'metar');
            try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
            const cs = document.getElementById('content-scroll'); if (cs) cs.scrollTop = 0;
         }

         function renderMetar(d) {
            try { if (typeof wxSetFromMetar === 'function') wxSetFromMetar(d); } catch (e) { console.warn('[wx]', e); }
            renderMetarKeyRow(d);
            const rawContainer = document.getElementById('rawMetar');
            const now = new Date(), metarTime = new Date(d.time.dt);
            const minAgo = Math.floor((now - metarTime) / 60000);
            rawContainer.innerHTML = formatRawMetar(d.raw);
            if (minAgo > 60) rawContainer.insertAdjacentHTML('beforeend', `<div style="margin-top:12px;padding:10px;background:rgba(255,69,58,0.1);border:1px solid var(--danger);border-radius:6px;text-align:center;"><div style="color:var(--danger);font-weight:800;font-size:12px;">⚠️ DATA OUTDATED (${minAgo}m old)</div></div>`);
            const rules = d.flight_rules;
            let css = 'cat-vfr';
            if (rules === 'MVFR') css = 'cat-mvfr'; if (rules === 'IFR') css = 'cat-ifr'; if (rules === 'LIFR') css = 'cat-lifr';
            updateHeaderCat(rules, css);
            
            // ── GET CURRENT ICAO FOR TREND ANALYSIS ──
            const icao = document.getElementById('icao').value.toUpperCase();
            
            // ── WIND with trend ──
            const gustStr = currentWind.gust > 0 ? `G${currentWind.gust}` : '';
            const windText = currentWind.none ? 'Wind not reported'
                : currentWind.dir === 'VRB' ? `VRB / ${currentWind.spd}${gustStr} kt`
                : typeof currentWind.dir !== 'number' ? `Direction not reported / ${currentWind.spd}${gustStr} kt`
                : `${String(currentWind.dir).padStart(3,'0')}° / ${currentWind.spd}${gustStr}kt`;
            const windTrend = (metarTrend(icao, 'windSpd', currentWind.spd, _metarObsMs(d)) || {}).trend;
            document.getElementById('mWind').innerHTML = windText + getTrendBadge(windTrend);
            
            // ── VISIBILITY with trend ──
            const visSM = visToSM(d.visibility?.value, d.units?.visibility);
            // Display raw value as the METAR gives it (e.g. "3500m", "10SM", "9999m")
            const rawVisUnit = (d.units?.visibility || 'sm').toLowerCase();
            let visText = '--';
            if (d.visibility?.value != null) {
                if (rawVisUnit === 'm') {
                    // Meters: show as-is (e.g. "3500m") or "10km+" if ≥9999m
                    visText = d.visibility.value >= 9999 ? '10km+' : `${d.visibility.value}m`;
                } else if (rawVisUnit === 'km') {
                    visText = d.visibility.value >= 10 ? '10km+' : `${d.visibility.value}km`;
                } else {
                    // Statute miles
                    visText = fmtVisSMRepr(d.visibility);
                }
            }
            const visTrend = (metarTrend(icao, 'vis', visSM ?? 10, _metarObsMs(d)) || {}).trend;
            document.getElementById('mVis').innerHTML = visText + getTrendBadge(visTrend);
            
            // ── CEILING with trend ──
            const c = d.clouds?.find(l => ['BKN','OVC','VV'].includes(l.type));
            const ceilText = c ? `${c.type} ${c.altitude == null ? '///' : String(c.altitude).padStart(3,'0')}` : metarSky(d).st === 'none' ? 'Not reported' : 'No ceiling';
            const ceilValue = getCeilingFt(d.clouds) ?? (metarSky(d).st === 'none' ? null : 99999); // feet AGL; 99999 = no ceiling, null = not reported (same as storeMetarForTrend)
            const ceilTrend = (metarTrend(icao, 'ceil', ceilValue, _metarObsMs(d)) || {}).trend;
            document.getElementById('mCeil').innerHTML = ceilText + getTrendBadge(ceilTrend);
            
            // ── ALTIMETER with trend ──
            const alt = d.altimeter?.value;
            // A METAR without these must not keep the previous airport's numbers on screen
            ['mAlt', 'mTempC', 'mTempF', 'mHumidity', 'mSpread'].forEach(id => { const e = document.getElementById(id); if (e) e.innerText = '--'; });
            if (alt) {
                const altHpa = currentMetar.altUnit === 'inHg' ? Math.round(alt * 33.8639) : alt;
                const altTrend = (metarTrend(icao, 'alt', altHpa, _metarObsMs(d)) || {}).trend;
                if (currentMetar.altUnit === 'hPa') { const inHg = (alt * 0.02953).toFixed(2); document.getElementById('mAlt').innerHTML = `Q${alt} / A${inHg}` + getTrendBadge(altTrend); }
                else { const hPa = Math.round(alt * 33.8639); document.getElementById('mAlt').innerHTML = `Q${hPa} / A${alt.toFixed(2)}` + getTrendBadge(altTrend); }
            }
            const t = d.temperature?.value, dew = d.dewpoint?.value;
            if (t != null) {
                document.getElementById('mTempC').innerText = `${t}°C / ${dew != null ? dew : '--'}°C`;
                document.getElementById('mTempF').innerText = `(${Math.round(t * 1.8 + 32)}°F)`;

                // Calculate Relative Humidity using Magnus formula
                if (dew != null) {
                    const rh = Math.round(100 * Math.exp((17.625 * dew) / (243.04 + dew)) / Math.exp((17.625 * t) / (243.04 + t)));
                    document.getElementById('mHumidity').innerText = `RH: ${rh}%`;

                    // Color code based on humidity level
                    const humidityEl = document.getElementById('mHumidity');
                    if (rh < 30) {
                        humidityEl.style.color = 'var(--warn)'; // Dry
                    } else if (rh > 80) {
                        humidityEl.style.color = 'var(--accent)'; // Very humid
                    } else {
                        humidityEl.style.color = 'var(--sub-text)'; // Normal
                    }

                    // Spread + fog risk indicator (T–Td spread ≤ 3 °C)
                    const sp = t - dew;
                    const spreadEl = document.getElementById('mSpread');
                    if (spreadEl) {
                        spreadEl.innerText = `Spread: ${sp.toFixed(1)}°C`;
                        if (sp <= 3) {
                            spreadEl.innerHTML += ' <span style="color:var(--warn);font-weight:700;">🌫 Fog risk</span>';
                        }
                    }
                } else {
                    document.getElementById('mHumidity').innerText = 'RH: --%';
                    document.getElementById('mSpread').innerText = 'Spread: --';
                }
            }
            const ageEl = document.getElementById('mAge');
            const obsTime = fmtHM(metarTime.getTime(), { sep: '' });
            ageEl.innerText    = `${obsTime} · ${minAgo}m ago`;
            ageEl.style.color      = minAgo > 60 ? 'var(--danger)' : minAgo > 45 ? 'var(--warn)' : 'var(--sub-text)';
            ageEl.style.fontWeight = minAgo > 60 ? '700' : '400';

            // ── SPECI / COR badge ──
            const speciBadge = document.getElementById('mSpeciBadge');
            if (speciBadge) {
                const type = (d.type || '').toUpperCase();
                if (type === 'SPECI') {
                    speciBadge.innerHTML = '<span style="background:rgba(255,159,10,0.15);border:1px solid var(--warn);color:var(--warn);font-size:12px;font-weight:800;padding:2px 8px;border-radius:4px;letter-spacing:0.5px;animation:lightPulse 1.5s infinite;">⚡ SPECI</span>';
                    speciBadge.title = 'Special observation — sudden significant change in conditions';
                } else if (type === 'COR') {
                    speciBadge.innerHTML = '<span style="background:rgba(10,132,255,0.1);border:1px solid var(--accent);color:var(--accent);font-size:12px;font-weight:800;padding:2px 8px;border-radius:4px;letter-spacing:0.5px;">✎ COR</span>';
                    speciBadge.title = 'Corrected observation';
                } else {
                    speciBadge.innerHTML = '';
                }
            }

            // ── PRESENT WEATHER (wx_codes) ──
            const wxEl = document.getElementById('mWx');
            if (wxEl) {
                const wxCodes = d.wx_codes || [];
                if (wxCodes.length === 0) {
                    wxEl.innerHTML = '<span style="color:var(--sub-text);font-size:12px;">NSW</span>';
                } else {
                    const wxColor = (repr) => {
                        if (/^[\+]?TS/.test(repr) || repr.includes('TS')) return 'var(--danger)';
                        if (/FG|FZFG|FZRA|FZDZ|IC|PL|SQ|FC/.test(repr))   return 'var(--warn)';
                        if (/SN|SG|GS|GR|BLSN|DRSN/.test(repr))            return '#85B7EB';
                        return 'var(--text)';
                    };
                    wxEl.innerHTML = wxCodes.map(wx => {
                        const col = wxColor(wx.repr);
                        return `<span style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:${col};font-size:12px;font-weight:700;padding:2px 8px;border-radius:4px;letter-spacing:0.3px;">${wx.repr}</span>`;
                    }).join(' ');
                }
            }

        }

        function renderSkyVisuals(m) {
            const container = document.getElementById('skyLayersContainer');
            container.innerHTML = '';
            // no cloud group at all (an automatic station whose sensor is out) is unknown, not clear (5.71.0; the large figures on top knew it since 5.68.0)
            if (!m.clouds || m.clouds.length === 0) { container.innerHTML = `<div class="sky-no-data">${metarSky(m).st === 'none' ? 'Not reported. Check ATIS or AWOS.' : 'Sky Clear (SKC/CLR)'}</div>`; return; }
            const sorted = [...m.clouds].sort((a, b) => (b.altitude == null ? -1 : b.altitude) - (a.altitude == null ? -1 : a.altitude));
            sorted.forEach(c => {
                const count = { FEW: 2, SCT: 4, BKN: 7, OVC: 8, VV: 8 }[c.type] || 0;
                let iconsHtml = '';
                for (let i = 0; i < count; i++) iconsHtml += `<svg class="sky-icon" viewBox="0 0 30 20"><path d="${CLOUD_ICON_PATH}"/></svg>`;
                const typeName = { FEW: 'Few', SCT: 'Scattered', BKN: 'Broken', OVC: 'Overcast', VV: 'Vert. Vis' }[c.type] || c.type;
                const layer = document.createElement('div'); layer.className = 'sky-layer';
                layer.innerHTML = `<div class="sky-icons-row">${iconsHtml}</div><div class="sky-layer-text">${typeName} ${c.altitude == null ? 'height unknown' : c.altitude * 100 + "'"}</div>`;
                container.appendChild(layer);
            });
        }

        function renderFlightRuleBar(m) {
            let ceiling = 99999;
            const ceilLayer = m.clouds?.find(c => ['BKN','OVC','VV'].includes(c.type) && c.altitude != null && isFinite(c.altitude));   // a layer without a height is skipped (like getCeilingFt), not 0 ft
            if (ceilLayer) ceiling = ceilLayer.altitude * 100;
            let vis = visToSM(m.visibility?.value, m.units?.visibility) ?? 10;

            const getStats = (val, type) => {
                let pct = 0, color = 'var(--success)';
                if (type === 'ceil') {
                    if (val < 500)  { pct = (val / 500) * 25; color = 'var(--lifr)'; }
                    else if (val < 1000) { pct = 25 + ((val - 500) / 500) * 25; color = 'var(--danger)'; }
                    else if (val <= 3000) { pct = 50 + ((val - 1000) / 2000) * 25; color = 'var(--mvfr)'; }
                    else { pct = 75 + Math.min(1, (val - 3000) / 3000) * 25; }
                }
                if (type === 'vis') {
                    if (val < 1) { pct = (val / 1) * 25; color = 'var(--lifr)'; }
                    else if (val < 3) { pct = 25 + ((val - 1) / 2) * 25; color = 'var(--danger)'; }
                    else if (val <= 5) { pct = 50 + ((val - 3) / 2) * 25; color = 'var(--mvfr)'; }
                    else { pct = 100; }
                }
                return { width: Math.max(5, pct) + '%', color };
            };

            const cStats = metarSky(m).st === 'none' ? { width: '0%', color: 'var(--warn)' } : getStats(ceiling, 'ceil');
            const vStats = m.visibility?.value == null ? { width: '0%', color: 'var(--sub-text)' } : getStats(vis, 'vis');
            const ceilBar = document.getElementById('gaugeCeil'); ceilBar.style.width = cStats.width; ceilBar.style.backgroundColor = cStats.color;
            document.getElementById('labelCeilVal').innerText = ceiling === 99999 ? ((m.clouds || []).some(c => ['BKN','OVC','VV'].includes(c.type)) ? 'height unknown' : metarSky(m).st === 'none' ? 'Not reported' : 'Unlimited') : `${ceiling} ft`;
            document.getElementById('labelCeilVal').style.color = cStats.color;
            const visBar  = document.getElementById('gaugeVis'); visBar.style.width  = vStats.width; visBar.style.backgroundColor = vStats.color;
            // Show raw METAR visibility value (same as the card above — no unit conversion)
            const rawVisUnit = (m.units?.visibility || 'sm').toLowerCase();
            let visLabel = '--';
            if (m.visibility?.value != null) {
                if (rawVisUnit === 'm')       visLabel = m.visibility.value >= 9999 ? '10km+' : `${m.visibility.value}m`;
                else if (rawVisUnit === 'km') visLabel = m.visibility.value >= 10   ? '10km+' : `${m.visibility.value}km`;
                else                         visLabel = fmtVisSMRepr(m.visibility).replace(/SM$/, ' SM');
            }
            document.getElementById('labelVisVal').innerText = visLabel;
            document.getElementById('labelVisVal').style.color = vStats.color;
            const rule  = m.flight_rules;
            const msgEl = document.getElementById('frMessage');
            const msgs  = { VFR: ["Visual Flight Rules (Vis > 5sm & Ceil > 3000')", 'var(--success)'], MVFR: ["Marginal VFR (Ceil 1000-3000' or Vis 3-5sm)", 'var(--mvfr)'], IFR: ["Instrument Flight Rules (Ceil < 1000' or Vis < 3sm)", 'var(--danger)'], LIFR: ["Low IFR (Ceil < 500' or Vis < 1sm)", 'var(--lifr)'] };
            if (msgs[rule]) { msgEl.innerText = msgs[rule][0]; msgEl.style.color = msgs[rule][1]; }
        }

        // Calculate bearing from point A to point B
        function getBearing(lat1, lon1, lat2, lon2) {
            const φ1 = lat1 * Math.PI / 180;
            const φ2 = lat2 * Math.PI / 180;
            const Δλ = (lon2 - lon1) * Math.PI / 180;
            
            const y = Math.sin(Δλ) * Math.cos(φ2);
            const x = Math.cos(φ1) * Math.sin(φ2) -
                      Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
            
            let θ = Math.atan2(y, x);
            let bearing = (θ * 180 / Math.PI + 360) % 360;
            return Math.round(bearing);
        }
        
        // Convert bearing to cardinal direction
        function bearingToCardinal(bearing) {
            const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
                          'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
            const index = Math.round(bearing / 22.5) % 16;
            return dirs[index];
        }
    
        // Safe distance extractor — handles both AVWX and cached shapes
        function getNm(item) {
            if (item.nautical_miles != null) return item.nautical_miles;      // cached old shape
            if (item.distance?.value != null) return item.distance.value;     // AVWX live shape
            return 0;
        }


        let _nearbyModalData = null;

        let _nearReq = 0;
        async function findNearbyStations(lat, lon) {
            const my = ++_nearReq;
            console.log(`[Nearby] 🔍 Called with lat=${lat}, lon=${lon}`);
        
            const list  = document.getElementById('nearList');
            const list2 = document.getElementById('nearList2');
        
            if (!list) {
                console.error('[Nearby] ❌ Element #nearList not found!');
                return;
            }
        
            const loadingHTML = '<span style="color:var(--sub-text);font-size:12px;">Scanning…</span>';
            list.innerHTML  = loadingHTML;
            if (list2) list2.innerHTML = loadingHTML;
        
            try {
                const url = `/api/weather?type=near&station=${(+lat).toFixed(4)},${(+lon).toFixed(4)}`;
                console.log(`[Nearby] 📡 Fetching: ${url}`);
        
                const data = await secureFetch(url);
                if (my !== _nearReq) return;   // another airport was opened meanwhile
                console.log('[Nearby] 📦 Raw API response:', data);
        
                // AVWX returns {0:{...}, 1:{...}, _meta:{...}} — convert to array
                let items;
                if (Array.isArray(data)) {
                    items = data;
                } else if (typeof data === 'object' && data !== null) {
                    items = Object.values(data).filter(item =>
                        item && typeof item === 'object' && !item.hasOwnProperty('key_used')
                    );
                } else {
                    items = [];
                }
        
                console.log(`[Nearby] 📊 Extracted ${items.length} items`);
        
                const currentIcao = document.getElementById('icao').value.toUpperCase();
        
                const others = items
                    .filter(item => {
                        const icao = item.station?.icao || item.icao || '';
                        return icao !== currentIcao;
                    })
                    .sort((a, b) => getNm(a) - getNm(b))
                    .slice(0, 5);
        
                console.log(`[Nearby] ✂️  After filter: ${others.length} stations`);
        
                // Clear both lists
                list.innerHTML  = '';
                if (list2) list2.innerHTML = '';
        
                if (others.length === 0) {
                    const emptyHTML = '<span style="color:var(--sub-text);font-size:12px;">No stations found nearby.</span>';
                    list.innerHTML  = emptyHTML;
                    if (list2) list2.innerHTML = emptyHTML;
                    return;
                }
        
                others.forEach(item => {
                    const icao = item.station?.icao || item.icao || '????';
                    const nm   = Math.round(getNm(item));
        
                    // Bearing calculation
                    const stn = item.station || item;
                    let bearingStr = '';
                    if (lat != null && lon != null && stn.latitude != null && stn.longitude != null) {
                        const bearing  = getBearing(lat, lon, stn.latitude, stn.longitude);
                        const cardinal = bearingToCardinal(bearing);
                        bearingStr = ` · ${bearing}° (${cardinal})`;
                    }
        
                    const innerHTML = `
                        <span>✈</span>
                        <span>${icao}</span>
                        <span style="color:var(--sub-text);font-size:12px;">${nm}nm${bearingStr}</span>`;
        
                    // ── Primary list (METAR tab) ──
                    const btn = document.createElement('div');
                    btn.className = 'nearby-btn';
                    btn.innerHTML = innerHTML;
                    btn.onclick   = () => openNearbyModal(item);
                    list.appendChild(btn);
        
                    // ── Mirror list (Weather tab) — clone with LIVE onclick handler ──
                    if (list2) {
                        const btn2 = document.createElement('div');
                        btn2.className = 'nearby-btn';
                        btn2.innerHTML = innerHTML;
                        btn2.onclick   = () => openNearbyModal(item);   // same closure, not innerHTML copy
                        list2.appendChild(btn2);
                    }
                });
        
                console.log('[Nearby] ✅ Rendered successfully in both lists');
        
            } catch(e) {
                if (my !== _nearReq) return;
                console.error('[Nearby] ❌ Error:', e);
                const errHTML = '<span style="color:var(--sub-text);font-size:12px;">Failed to load nearby stations.</span>';
                list.innerHTML  = errHTML;
                if (list2) list2.innerHTML = errHTML;
            }
        }

        async function openNearbyModal(item) {
            const stn  = item.station || item;
            const icao = stn.icao || '????';
            const nm   = Math.round(getNm(item));
            _nearbyModalData = { station: stn, nm };

            // Populate static fields immediately
            document.getElementById('nearModalIcao').innerText  = icao;
            document.getElementById('nearModalName').innerText  = stn.name || stn.city || '--';
            document.getElementById('nearModalDist').innerText  = `${nm} nm`;
            document.getElementById('nearModalElev').innerText  = stn.elevation_ft != null && isFinite(stn.elevation_ft) ? `${stn.elevation_ft} ft` : '--';   // 0 ft is an elevation, too
            document.getElementById('nearModalCoords').innerText =
                (stn.latitude != null && stn.longitude != null)
                    ? `${stn.latitude.toFixed(2)}, ${stn.longitude.toFixed(2)}`
                    : '--';

            const catEl = document.getElementById('nearModalCat');
            catEl.innerText = '--'; catEl.className = 'badge badge-cat';
            document.getElementById('nearModalWeather').innerHTML =
                '<div style="display:flex;align-items:center;justify-content:center;gap:8px;padding:8px 0;">' +
                '<span style="color:var(--accent);">⏳</span><span>Fetching current weather...</span></div>';

            document.getElementById('nearbyModal').classList.add('active');

            // Fetch METAR for preview
            try {
                const m = await secureFetch(`/api/weather?type=metar&station=${icao}`);
                if (m && !m.error) {
                    const rules  = m.flight_rules || '--';
                    const cssMap = { VFR:'cat-vfr', MVFR:'cat-mvfr', IFR:'cat-ifr', LIFR:'cat-lifr' };
                    catEl.innerText = rules;
                    catEl.className = 'badge badge-cat ' + (cssMap[rules] || '');

                    // the same figures as on the METAR tab: speeds converted (m/s, km/h), gusts, and "not reported" where the report says nothing
                    const w     = metarWind(m), wind = w ? windFigure(w.dir, w.spd, w.gust) : 'Not reported';
                    const vis   = visFigure(m) || 'Not reported';
                    const sky   = metarSky(m), ceilFt = getCeilingFt(m.clouds), low = sky.layers[0];
                    const ceil  = ceilFt != null ? formatAltDisplay(ceilFt)
                        : sky.st === 'none' ? 'Not reported'
                        : sky.layers.some(c => ['BKN', 'OVC', 'VV'].includes(c.type)) ? 'Height unknown'
                        : 'None' + (low && low.altitude != null ? ` (${low.type} ${formatAltDisplay(low.altitude * 100)})` : '');
                    const temp  = m.temperature?.value != null ? `${m.temperature.value}°C` : '--';
                    const alt   = m.altimeter?.value
                        ? (m.altimeter.value < 200 ? `A${m.altimeter.value.toFixed(2)}` : `Q${m.altimeter.value}`)
                        : '--';
                    const mins  = Math.floor((Date.now() - new Date(m.time?.dt)) / 60000);
                    const ageColor = mins > 60 ? 'var(--danger)' : 'var(--sub-text)';

                    document.getElementById('nearModalWeather').innerHTML = `
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
                            <div style="background:rgba(255,255,255,0.04);border-radius:8px;padding:8px;">
                                <div style="font-size:12px;color:var(--sub-text);margin-bottom:2px;text-transform:uppercase;">Wind</div>
                                <div style="font-size:14px;font-weight:700;color:var(--text);">${wind}</div>
                            </div>
                            <div style="background:rgba(255,255,255,0.04);border-radius:8px;padding:8px;">
                                <div style="font-size:12px;color:var(--sub-text);margin-bottom:2px;text-transform:uppercase;">Visibility</div>
                                <div style="font-size:14px;font-weight:700;color:var(--text);">${vis}</div>
                            </div>
                            <div style="background:rgba(255,255,255,0.04);border-radius:8px;padding:8px;">
                                <div style="font-size:12px;color:var(--sub-text);margin-bottom:2px;text-transform:uppercase;">Ceiling</div>
                                <div style="font-size:14px;font-weight:700;color:var(--text);">${ceil}</div>
                            </div>
                            <div style="background:rgba(255,255,255,0.04);border-radius:8px;padding:8px;">
                                <div style="font-size:12px;color:var(--sub-text);margin-bottom:2px;text-transform:uppercase;">Temp · Alt</div>
                                <div style="font-size:13px;font-weight:700;color:var(--text);">${temp} · ${alt}</div>
                            </div>
                        </div>
                        <div style="font-size:12px;color:${ageColor};text-align:right;padding-top:4px;border-top:1px solid var(--border);">
                            ${mins > 60 ? '⚠️ ' : ''}Updated ${mins}m ago
                        </div>`;
                } else {
                    document.getElementById('nearModalWeather').innerHTML =
                        '<div style="color:var(--sub-text);text-align:center;padding:8px;">No weather data for this station.</div>';
                }
            } catch(e) {
                document.getElementById('nearModalWeather').innerHTML =
                    '<div style="color:var(--sub-text);text-align:center;padding:8px;">Could not load weather. Check connection.</div>';
            }
        }

        function closeNearbyModal() {
            document.getElementById('nearbyModal').classList.remove('active');
            _nearbyModalData = null;
        }

        function loadNearbyFromModal() {
            if (!_nearbyModalData) return;
            const icao = _nearbyModalData.station.icao;
            closeNearbyModal();
            document.getElementById('icao').value = icao;
            loadData();
        }

        // ================================================================
        // SUPPLEMENTARY AIRPORT DATA (aviationweather.gov)
        // ================================================================
        async function fetchAirportSupplementary(icao) {
            const cacheKey = `cache_aw_airport_${icao}`;
            const cached   = localStorage.getItem(cacheKey);
            if (cached) {
                const c = JSON.parse(cached);
                if (Date.now() - c.ts < 3600000) return c.data; // 1h cache
            }
            try {
                const res  = await fetch(`https://aviationweather.gov/api/data/airport?ids=${icao}&format=json`);
                if (!res.ok) return null;
                const arr  = await res.json();
                const data = Array.isArray(arr) ? arr[0] : null;
                if (!data) return null;
        
                // Parse comm frequencies out of the freqs string if present
                // awc returns a simple object; extract what's useful
                const result = {
                    comms: [],
                    runwayStr: data.runways || ''
                };
        
                // Some stations have a freqs field as a pipe-separated string
                if (data.freqs) {
                    const parts = data.freqs.split('|').filter(Boolean);
                    parts.forEach(p => {
                        const m = p.match(/([A-Z\/\s]+)\s+([\d.]+)/);
                        if (m) result.comms.push({ type: m[1].trim(), frequency: m[2] });
                    });
                }
        
                localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: result }));
                return result;
            } catch(e) {
                console.warn('[AirportSupp] Failed:', e);
                return null;
            }
        }
    
        // ── Frequencies, and the telephone numbers of ATIS / AWOS / ASOS (public/airportfrequencies.js) ──
        // United States: the FAA's own list. Taiwan: the CAA's eAIP. Other countries: OurAirports, kept by volunteers. The note below the list names the source and its date.
        const FREQ_NAMES = { CLD: 'Clearance', GND: 'Ground', TWR: 'Tower', UNIC: 'UNICOM', 'A/D': 'App / Dep', APP: 'Approach', DEP: 'Departure', CNTR: 'Center', FSS: 'Flight service', GCO: 'Ground outlet',
            RMP: 'Ramp', ADV: 'Advisory', PRM: 'Monitor', OPS: 'Operations', PTD: 'Pilot to dispatcher', PMSV: 'Pilot to weather office' };
        const FREQ_ROWS = /^(A\/D|APP|DEP|CNTR|FSS|GCO|RMP|ADV|PRM|GCA|OPS|PTD|PMSV)$/;   // a line each below the cards: their text needs the room
        const _freqNo = f => { const s = String(f == null ? '' : f); return /^\d+$/.test(s) ? s + '.0' : s; };   // 125 → 125.0
        function _freqSource(icao) {
            try { return FREQ_FAA[icao] ? { us: true, name: 'FAA data', eff: FREQ_SRC.FAA, check: 'Chart Supplement' } : FREQ_TW[icao] ? { name: 'Taiwan CAA eAIP', eff: FREQ_SRC.TW, check: 'current AIP' } : null; } catch (e) { return null; }
        }
        /** "0500-2100" → "0500–2100 local time"; "2100-1600Z" → "2100–1600 UTC"; "24" → "24 hours"; longer texts stay as the FAA writes them ("Z++" is UTC, one hour earlier in summer) */
        function _towerHours(h) {
            const s = String(h || '').replace(/(\d{4}) ?- ?(\d{4})/g, '$1–$2');
            if (!s || s === '24') return s && '24 hours';
            if (/Z ?\+\+/.test(s)) return s.replace(/Z ?\+\+/g, 'Z') + ' (Z = UTC, one hour earlier in daylight saving time)';
            return /\dZ/.test(s) ? s.replace(/^(\d{4}–\d{4})Z$/, '$1 UTC') : s + (/^\d{4}–\d{4}$/.test(s) ? ' local time' : ' (local time)');
        }
        function _freqCards(list, us) {
            const tower = us && list.some(e => e.t === 'TWR'), cards = [], rows = new Map();
            for (const e of list) {
                if (e.f == null) continue;   // a telephone number only
                const name = FREQ_NAMES[e.t] || e.t, said = [name, e.t, e.t === 'CLD' ? 'CLNC DEL' : ''].some(x => x.toUpperCase() === String(e.d || '').trim().toUpperCase());
                const more = [said ? '' : e.d, e.i ? 'first call' : '', tower && e.t === 'CTAF' ? 'when the tower is closed' : ''].filter(Boolean).join(' · ');
                const head = `<div class="freq-type">${escHtml(name)}${more ? `<span class="freq-sub">${escHtml(more)}</span>` : ''}</div>`, no = `<span>${escHtml(_freqNo(e.f))}</span>`;
                if (FREQ_ROWS.test(e.t)) rows.set(head, (rows.get(head) || '') + no);   // one line for all frequencies with the same name and text
                else cards.push(`<div class="freq-card">${head}<div class="freq-val">${no}</div></div>`);
            }
            return cards.join('') + [...rows].map(([head, no]) => `<div class="freq-card freq-row">${head}<div class="freq-val">${no}</div></div>`).join('');
        }
        function _freqNote(icao, list, src) {
            const t = list.find(e => e.h), old = src && Date.now() - Date.parse(src.eff) > 56 * 86400000;   // two FAA cycles
            return '<div class="freq-note">' + (t ? `<div>${escHtml(`${t.c ? t.c + ' ' : ''}TOWER ${_towerHours(t.h)}`)}</div>` : '')
                + (src ? `<div${old ? ' class="freq-old"' : ''}>${old ? '⚠️ ' : ''}${src.name}, effective ${_fmtCycleDate(Date.parse(src.eff))}${old ? ': more than 8 weeks old, some may have changed' : ''}. Check the ${src.check} before you fly.</div>`
                    : `<div><a href="https://ourairports.com/airports/${encodeURIComponent(icao)}/frequencies.html" target="_blank" rel="noopener">OurAirports ↗</a> data, kept by volunteers. Check the official AIP before you fly.</div>`) + '</div>';
        }
        /** One card for each number: a tap calls it. The same number for ATIS and AWOS is one card. */
        function _freqPhones(list) {
            const by = new Map();
            const add = (l, v) => { if (v != null && !l.includes(v)) l.push(v); };
            for (const e of list) String(e.p || '').split(',').filter(Boolean).forEach((n, i) => {
                const x = by.get(n) || { names: [], ways: [], f: [], nth: i };
                add(x.names, e.t); add(x.ways, (/arrivals|departures/.exec(e.d || '') || [''])[0]); add(x.f, _freqNo(e.f) || null); x.nth = Math.min(x.nth, i);
                by.set(n, x);
            });
            // one number for both arrivals and departures is just "ATIS"; a second number of the same service says so
            const label = x => [x.names.join(' / ') + (x.ways.length === 1 && x.ways[0] ? ' ' + x.ways[0] : ''), x.f.join(' / '), ['', '2nd number', '3rd number'][x.nth]].filter(Boolean).join(' · ');
            // The FAA gives a few numbers at two airports, in its table and in its book (12/2026: Belmont, Mississippi = Clovis, New Mexico). One of them must be wrong; the recording says which station it is.
            // (A code that changed has the very same entries as the new code: no second airport.)
            const twin = n => { try { return Object.keys(FREQ_FAA).find(k => FREQ_FAA[k].some(e => e.p && !list.includes(e) && e.p.split(',').includes(n))) || ''; } catch (e) { return ''; } };
            return [...by].map(([n, x]) => [n, x, twin(n)]).map(([n, x, two]) => `<a class="phone-card" href="tel:+1${n.replace(/\D/g, '')}"><span class="phone-label">${escHtml(label(x))}</span><span class="phone-number">📞 ${escHtml(n)}</span>${two ? `<span class="phone-twin">The FAA lists this number for ${escHtml(two)} too. Listen for the station's name.</span>` : ''}</a>`).join('');
        }
        function renderInfoFrequencies(d, fContainer) {
            const icao = (d.icao || '').toUpperCase();
            if (!icao || !fContainer) return;
            let list = null;
            try { list = lookupFrequencies(icao); } catch (e) { console.warn('[FreqDB] Lookup error:', e); }
            const src = _freqSource(icao), onAir = (list || []).some(e => e.f != null);

            if (onAir) {
                fContainer.innerHTML = _freqCards(list, !!(src && src.us)) + _freqNote(icao, list, src);
            } else {
                // ── Layer 2: AVWX frequencies[] ──
                const avwxFreqs = (d.frequencies || []).slice(0, 12);
                if (avwxFreqs.length > 0) {
                    fContainer.innerHTML = '';
                    avwxFreqs.forEach(f => {
                        const card = document.createElement('div'); card.className = 'freq-card';
                        card.innerHTML = `<div class="freq-type">${f.type || '--'}</div><div class="freq-val">${f.frequency || '--'}</div>`;
                        fContainer.appendChild(card);
                    });
                } else {
                    // ── Layer 3: aviationweather.gov ──
                    fContainer.innerHTML = '<div style="color:var(--sub-text);font-size:12px;padding:6px;">Checking online…</div>';
                    fetchAirportSupplementary(icao).then(awData => {
                        const awFreqs = awData?.comms || [];
                        if (awFreqs.length > 0) {
                            fContainer.innerHTML = '';
                            awFreqs.forEach(f => {
                                const card = document.createElement('div'); card.className = 'freq-card';
                                card.innerHTML = `<div class="freq-type">${f.type || '--'}</div><div class="freq-val">${f.frequency || '--'}</div>`;
                                fContainer.appendChild(card);
                            });
                        } else {
                            fContainer.innerHTML = `
                                <div style="grid-column:1/-1;font-size:12px;color:var(--sub-text);padding:8px;text-align:center;">
                                    No frequency data available.
                                    <a href="https://ourairports.com/airports/${icao}/frequencies.html" target="_blank"
                                       style="color:#e8a020;margin-left:6px;text-decoration:none;">OurAirports ↗</a>
                                </div>`;
                        }
                    });
                }
            }

            // ── ATIS / AWOS / ASOS by telephone: United States only (no other country's list has numbers) ──
            const wrap = document.getElementById('atisPhoneWrap'), box = document.getElementById('atisPhones');
            if (!wrap || !box) return;
            wrap.hidden = !(src && src.us);
            if (!wrap.hidden) box.innerHTML = _freqPhones(list || []) || '<div class="phone-none">The FAA lists no telephone number for the weather here.</div>';
        }
        /** The airport's own data did not come (no connection, an outage, an unknown code): nothing of the airport before stays in the Info tab.
         *  Its frequencies and telephone numbers are in the app itself, so they are shown all the same. */
        function showInfoWithout(icao, why) {
            const code = String(icao || '').toUpperCase(), el = id => document.getElementById(id), put = (id, s) => { if (el(id)) el(id).innerText = s; };
            put('infoName', code);
            ['infoLoc', 'infoCodes', 'infoElev', 'infoCoords', 'infoMagVar', 'calcPA', 'calcDA', 'calcISA', 'infoSun', 'sunHelper'].forEach(id => put(id, id === 'sunHelper' ? '' : '--'));
            if (el('infoSun')) { el('infoSun').onclick = null; el('infoSun').style.textDecoration = 'none'; }
            if (el('runwayListComplex')) el('runwayListComplex').innerHTML = '';
            if (el('offWarnWrap')) { el('offWarnWrap').hidden = true; _owToken++; _owLast = null; }
            try { renderAirportPubs({ icao: code }); } catch (e) { if (el('infoPubs')) el('infoPubs').innerHTML = ''; }
            const fc = el('freqContainer');
            if (!fc) return;
            let known = false; try { known = !!lookupFrequencies(code); } catch (e) { /* the list did not load */ }
            if (known) { renderInfoFrequencies({ icao: code }, fc); return; }
            fc.innerHTML = `<div class="freq-note">⚠️ ${escHtml(why)}</div>`;
            if (el('atisPhoneWrap')) el('atisPhoneWrap').hidden = true;
        }
        // ── AIRAC cycles: every 28 days; the FAA Chart Supplement changes every second cycle ──
        // Reference: AIRAC 2611 = 0901Z 29 Oct 2026, also a Chart Supplement start (both checked on faa.gov).
        const AIRAC_REF_MS = Date.UTC(2026, 9, 29, 9, 1), AIRAC_MS = 28 * 86400000;
        /** AIRAC cycle in force at ms: { id: 'YYNN', eff: ms } (NN = cycle number within the year of its effective date). */
        function airacAt(ms) {
            const n = Math.floor((ms - AIRAC_REF_MS) / AIRAC_MS), eff = AIRAC_REF_MS + n * AIRAC_MS;
            const y = new Date(eff).getUTCFullYear();
            const nFirst = Math.ceil((Date.UTC(y, 0, 1) - AIRAC_REF_MS) / AIRAC_MS);   // first cycle effective in that year
            return { id: String(y % 100).padStart(2, '0') + String(n - nFirst + 1).padStart(2, '0'), eff };
        }
        /** FAA Chart Supplement edition in force at ms (56-day editions, named by their AIRAC cycle). */
        function chartSupplementAt(ms) {
            const k = Math.floor((ms - AIRAC_REF_MS) / (2 * AIRAC_MS));
            return airacAt(AIRAC_REF_MS + k * 2 * AIRAC_MS);
        }
        // Official AIP portals by ICAO prefix (checked links only). Many states publish airports in AIP part AD 2.
        // Add a country: 'XX': { name, url, how } — `how` tells the pilot where to tap after opening it.
        const AIP_PORTALS = {
            // Keyed by ICAO prefix (2 letters, or 1 for C/Y). Landing pages only: dated issue folders change every AIRAC.
            // Checked Dec 2026 (EVA Air network). Not listed (site unreachable from our checks): Japan, Korea, Vietnam, Indonesia, Netherlands, Italy, China.
            RC: { name: 'Taiwan CAA eAIP', url: 'https://ais.caa.gov.tw/eaip/', how: 'Open the Currently Effective Issue → AD 2' },
            VH: { name: 'Hong Kong AIS eAIP', url: 'https://www.ais.gov.hk/', how: 'eAIP → current issue → AD 2' },
            VM: { name: 'Macao AIP (AACM)', url: 'https://www.aacm.gov.mo/en/industry-page/DataCompilation/AIP', how: 'Open the AIP → AD 2' },
            WS: { name: 'Singapore AIM eAIP', url: 'https://aim-sg.caas.gov.sg/aip/', how: 'Current issue → AD 2' },
            VT: { name: 'Thailand CAAT eAIP', url: 'https://aip.caat.or.th/', how: 'Pick the issue already in effect → AD 2' },
            WM: { name: 'Malaysia CAAM eAIP', url: 'https://aip.caam.gov.my/aip/eAIP/history-en-MS.html', how: 'Pick the issue already in effect → AD 2' },
            WB: { name: 'Malaysia CAAM eAIP', url: 'https://aip.caam.gov.my/aip/eAIP/history-en-MS.html', how: 'Pick the issue already in effect → AD 2' },
            RP: { name: 'Philippines CAAP AIS', url: 'https://ais.caap.gov.ph/aip', how: 'AIP → AD 2', login: true },
            EG: { name: 'UK AIP (NATS)', url: 'https://nats-uk.ead-it.com/cms-nats/opencms/en/Publications/AIP/', how: 'Current AIRAC issue → AD 2' },
            LF: { name: 'France SIA eAIP', url: 'https://www.sia.aviation-civile.gouv.fr/', how: 'eAIP France → AD 2' },
            LO: { name: 'Austria eAIP (Austro Control)', url: 'https://eaip.austrocontrol.at/', how: 'Issue in effect → AD 2' },
            ED: { name: 'Germany AIP (DFS)', url: 'https://aip.dfs.de/', how: 'AIP IFR → AD 2' },
            LK: { name: 'Czech eAIP (ANS CR)', url: 'https://aim.rlp.cz/eaip/html/index.html', how: 'English → AD 2' },
            LT: { name: 'AIP Turkey (DHMI)', url: 'https://www.dhmi.gov.tr/Sayfalar/aipturkey.aspx', how: 'AIP → AD 2', login: true },
            C:  { name: 'NAV CANADA publications', url: 'https://www.navcanada.ca/en/aeronautical-information/aip-canada.aspx', how: 'Aerodrome data is in the CFS / CAP' },
            Y:  { name: 'Airservices Australia AIP', url: 'https://www.airservicesaustralia.com/aip/aip.asp', how: 'Accept the terms → ERSA (aerodromes) / DAP (charts)' }
        };
        // Official national weather services by ICAO prefix (same keys as AIP_PORTALS). Landing pages that loaded in our Dec 2026 check;
        // left out because the site blocked or timed out on the check: Korea, Malaysia, Indonesia, UK, China, Vietnam, India, Netherlands, Italy, Turkey.
        const WX_SERVICES = {
            RC: { name: 'ANWS aviation weather (CAA Taiwan)', url: 'https://aoaws.anws.gov.tw/', what: 'Aviation weather, observations, lightning' },
            RJ: { name: 'JMA aviation weather', url: 'https://www.data.jma.go.jp/airinfo/index.html', what: 'TAF, SIGMET, charts (in Japanese)' },
            RO: { name: 'JMA aviation weather', url: 'https://www.data.jma.go.jp/airinfo/index.html', what: 'TAF, SIGMET, charts (in Japanese)' },
            VH: { name: 'Hong Kong Observatory', url: 'https://www.hko.gov.hk/en/', what: 'Warnings, radar, satellite' },
            VM: { name: 'Macao SMG', url: 'https://www.smg.gov.mo/en', what: 'Warnings, radar, forecasts' },
            VT: { name: 'Thai Meteorological Department', url: 'https://www.tmd.go.th/en', what: 'Forecasts, warnings, radar' },
            WS: { name: 'Meteorological Service Singapore', url: 'https://www.weather.gov.sg/home/', what: 'Forecasts, rain radar; aviation pages need a sign-in' },
            RP: { name: 'PAGASA', url: 'https://www.pagasa.dost.gov.ph/', what: 'Forecasts, tropical cyclone bulletins, radar' },
            ED: { name: 'DWD aviation (Deutscher Wetterdienst)', url: 'https://www.dwd.de/EN/specialusers/aviation/aviation_node.html', what: 'Aviation weather services' },
            LF: { name: 'Météo-France AEROWEB', url: 'https://aviation.meteo.fr/', what: 'METAR, TAF, charts', login: true },
            C:  { name: 'Environment Canada weather', url: 'https://weather.gc.ca/', what: 'Forecasts, radar, warnings' },
            Y:  { name: 'Bureau of Meteorology aviation', url: 'https://www.bom.gov.au/aviation/', what: 'TAF, area forecasts, radar' }
        };
        function wxServiceFor(icao) {
            icao = String(icao || '').toUpperCase();
            if (/^(K[A-Z0-9]{3}|P[A-Z]{3})$/.test(icao)) return { name: 'Aviation Weather Center (NOAA)', url: `https://aviationweather.gov/data/metar/?ids=${encodeURIComponent(icao)}`, what: `METAR & TAF for ${icao}` };
            return WX_SERVICES[icao.slice(0, 2)] || (icao.length === 4 ? WX_SERVICES[icao[0]] : null) || null;
        }
        function aipPortalFor(icao) { icao = String(icao || '').toUpperCase(); return AIP_PORTALS[icao.slice(0, 2)] || (icao.length === 4 ? AIP_PORTALS[icao[0]] : null) || null; }
        function _usFaaId(d) {
            const icao = String(d.icao || '').toUpperCase();
            const us = d.country === 'US' || /^K[A-Z0-9]{3}$/.test(icao);
            if (!us) return null;
            return /^[KP][A-Z0-9]{3}$/.test(icao) ? icao.slice(1) : (icao.length === 3 ? icao : null);   // KSFO → SFO, PANC → ANC
        }
        function _fmtCycleDate(ms) { const d = new Date(ms); return `${d.getUTCDate()} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getUTCMonth()]} ${d.getUTCFullYear()}`; }
        function _countryName(cc) { try { return cc ? new Intl.DisplayNames(['en'], { type: 'region' }).of(cc) : ''; } catch (e) { return cc || ''; } }
        function renderAirportPubs(d) {
            const box = document.getElementById('infoPubs');
            if (!box) return;
            const icao = String(d.icao || '').toUpperCase(), now = Date.now();
            const row = (icon, title, sub, url) => `<a class="pub-row" href="${escHtml(url)}" target="_blank" rel="noopener"><span class="pub-ico" aria-hidden="true">${icon}</span>` +
                `<span class="pub-txt"><span class="pub-title">${escHtml(title)}</span><span class="pub-sub">${escHtml(sub)}</span></span><span class="pub-go" aria-hidden="true">↗</span></a>`;
            const rows = [];
            const faa = _usFaaId(d);
            if (faa) {
                const B = 'https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products';
                const cs = chartSupplementAt(now), tpp = airacAt(now);
                rows.push(row('📘', 'Chart Supplement (A/FD)', `FAA · edition ${cs.id} · from ${_fmtCycleDate(cs.eff)} · ${faa} pages`, `${B}/dafd/search/results/?cycle=${cs.id}&ident=${encodeURIComponent(faa)}`));
                rows.push(row('🗺️', 'Charts: airport diagram & procedures', `FAA d-TPP · cycle ${tpp.id} · from ${_fmtCycleDate(tpp.eff)}`, `${B}/dtpp/search/results/?cycle=${tpp.id}&ident=${encodeURIComponent(faa)}`));
                rows.push(row('🏛️', 'FAA airport data (Form 5010)', 'Runways, lighting, services, remarks', `https://nfdc.faa.gov/nfdcApps/services/ajv5/airportDisplay.jsp?airportId=${encodeURIComponent(faa)}`));
                const w = wxServiceFor(icao);
                if (w) rows.push(row('🌦️', `Official weather: ${w.name}`, w.what, w.url));
            } else {
                const p = aipPortalFor(icao);
                const country = _countryName(d.country);
                if (p) rows.push(row('📘', `Official AIP: ${p.name}`, `${p.login ? 'Sign-in required · ' : ''}${p.how} → ${icao}`, p.url));
                const w = wxServiceFor(icao);
                if (w) rows.push(row('🌦️', `Official weather: ${w.name}`, `${w.login ? 'Sign-in required · ' : ''}${w.what}`, w.url));
                rows.push(row('🔎', `Find the official AIP${country ? ' for ' + country : ''}`, `Web search: ${country || icao} eAIP AD 2 ${icao}`,
                    `https://www.google.com/search?q=${encodeURIComponent(`${country} eAIP AD 2 ${icao}`.trim())}`));
            }
            box.innerHTML = rows.join('') + `<div class="pub-note">Official sources open in a new tab. Check the effective date before use${faa ? '' : '; some sites need a free sign-up'}.</div>`;
        }
        // ── Official warnings (5.37.0; US 5.38.0) ── Hong Kong Observatory, Taiwan CWA county warnings, US NWS alerts, via
        // /api/obs-history?warnings=1 (keys stay on the server; 5 min cache there and in secureFetch).
        const OW_NAMES = { HKO: 'Hong Kong Observatory', CWA: 'Taiwan Central Weather Administration', NWS: 'US National Weather Service' };
        let _owLast = null, _owToken = 0;
        function owSupported(icao) { icao = String(icao || '').toUpperCase(); return /^(VH|RC)/.test(icao) || /^(K[A-Z0-9]{3}|P[A-Z]{3})$/.test(icao); }
        async function loadOfficialWarnings(icao, lat, lon) {
            const wrap = document.getElementById('offWarnWrap'), box = document.getElementById('offWarn');
            if (!wrap || !box) return;
            icao = String(icao || '').toUpperCase();
            const tok = ++_owToken;
            if (!owSupported(icao)) { wrap.hidden = true; _owLast = null; return; }
            wrap.hidden = false;
            if (!_owLast || _owLast.icao !== icao) box.innerHTML = '<div class="ow-none">Checking official warnings…</div>';
            let d;
            const pt = isFinite(lat) && isFinite(lon) && lat !== null && lon !== null ? `&lat=${Number(lat).toFixed(3)}&lon=${Number(lon).toFixed(3)}` : '';
            try { d = await secureFetch('/api/obs-history?warnings=1&icao=' + encodeURIComponent(icao) + pt); }
            catch (e) { d = { icao, error: 'unavailable' }; }
            if (tok !== _owToken) return;   // another airport was opened meanwhile
            _owLast = Object.assign({ icao, at: Date.now() }, d);
            renderOfficialWarnings();
            try { owMaybePopup(_owLast); } catch (e) { console.warn('[warn popup]', e); }
        }
        // One-time pop-up (5.38.0): the first time this device sees a warning in force at the loaded airport, show it.
        // Seen ids live in efb_warn_seen (device-local) until the warning ends (or 2 days when it has no end time).
        const OW_SEEN_KEY = 'efb_warn_seen';
        function _owSeenGet() {
            let m = {};
            try { m = JSON.parse(localStorage.getItem(OW_SEEN_KEY) || '{}') || {}; } catch (e) { m = {}; }
            const now = Date.now(); for (const k of Object.keys(m)) if (!(m[k] > now)) delete m[k];
            return m;
        }
        function _owId(icao, w) { return `${icao}|${w.title || ''}|${w.issued || ''}`; }
        function owMaybePopup(d) {
            if (!d || !d.icao || d.error || d.configured === false || !Array.isArray(d.warnings) || !d.warnings.length) return;
            if (localStorage.getItem('efb_warn_popup') === 'off') return;   // Settings → Weather & units → Warning pop-ups
            const seen = _owSeenGet();
            const fresh = d.warnings.filter(w => !seen[_owId(d.icao, w)]);
            if (!fresh.length) return;
            let tries = 0;
            const ready = () => {
                const vis = id => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none'; };
                const setup = [...document.querySelectorAll('.setup-overlay')].some(e => getComputedStyle(e).display !== 'none');   // first-run storage choice, access code, etc.
                return !vis('launchScreen') && !vis('accessGate') && !setup && !vis('welcomeOverlay') &&
                    !document.querySelector('.modal-overlay.active, .whatsnew-overlay.active, .whatsnew-overlay.show');   // What's New / onboarding cards too
            };
            const show = () => {
                if (!_owLast || _owLast.icao !== d.icao || localStorage.getItem('efb_warn_popup') === 'off') return;   // another airport opened, or turned off meanwhile
                if (!ready()) { if (++tries < 300) setTimeout(show, 1000); return; }   // up to 5 min (first-run set-up can take a while)
                const m = _owSeenGet(), now = Date.now();
                fresh.forEach(w => { const end = Date.parse(w.expires); m[_owId(d.icao, w)] = isFinite(end) && end > now ? end : now + 2 * 86400000; });
                try { localStorage.setItem(OW_SEEN_KEY, JSON.stringify(m)); } catch (e) {}
                owShowPopup(d, fresh);
            };
            setTimeout(show, 600);
        }
        function owShowPopup(d, list) {
            let el = document.getElementById('owModal');
            if (!el) {
                el = document.createElement('div'); el.id = 'owModal'; el.className = 'modal-overlay';
                el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'owModalTitle');
                el.addEventListener('click', e => { if (e.target === el) owClosePopup(); });
                document.body.appendChild(el);
            }
            const rows = list.slice(0, 5).map(w => {
                const when = _owWhen(w);
                return `<div class="ow-pop-row"><b>${escHtml(w.title || 'Warning')}</b>${[w.local, when].filter(Boolean).length ? `<span>${escHtml([w.local, when].filter(Boolean).join(' · '))}</span>` : ''}</div>`;
            }).join('') + (list.length > 5 ? `<div class="ow-pop-row"><span>+ ${list.length - 5} more</span></div>` : '');
            el.innerHTML = `<div class="ow-pop" onclick="event.stopPropagation()">
                <div class="ow-pop-head"><span aria-hidden="true">⚠️</span><div><div id="owModalTitle" class="ow-pop-title">Official ${list.length > 1 ? 'warnings' : 'warning'} at ${escHtml(d.icao)}</div><div class="ow-pop-src">${escHtml(OW_NAMES[d.source] || 'Official source')}</div></div></div>
                ${rows}
                <div class="ow-pop-note">Shown once. The full text is on the Info page.</div>
                <div class="ow-pop-btns"><button type="button" class="ow-pop-btn" onclick="owClosePopup()">OK</button><button type="button" class="ow-pop-btn primary" onclick="owViewDetails()">View details</button></div>
            </div>`;
            el.classList.add('active');
            setTimeout(() => { const b = el.querySelector('.ow-pop-btn.primary'); if (b) b.focus(); }, 50);
        }
        function renderWarnPopPicker() {
            const box = document.getElementById('warnPopBody'), cur = document.getElementById('warnPopCur');
            const on = localStorage.getItem('efb_warn_popup') !== 'off';
            if (cur) cur.textContent = on ? 'On' : 'Off';
            const fold = document.getElementById('warnPopFold');
            if (!box || (fold && !fold.open)) return;
            box.innerHTML = `<div class="la-modes rw-seg" role="radiogroup">${[['on', 'On', 'once per warning'], ['off', 'Off', 'Info page only']].map(([v, t, sub]) => `<button type="button" class="la-mode${(on ? 'on' : 'off') === v ? ' on' : ''}" role="radio" aria-checked="${(on ? 'on' : 'off') === v}" data-v="${v}" onclick="setWarnPopPref(this.dataset.v)"><b>${t}</b><small>${sub}</small></button>`).join('')}</div>`;
        }
        function setWarnPopPref(v) { if (v !== 'on' && v !== 'off') return; syncPref('efb_warn_popup', v); renderWarnPopPicker(); }
        function owClosePopup() { const el = document.getElementById('owModal'); if (el) el.classList.remove('active'); }
        function owViewDetails() {
            owClosePopup();
            try { if (typeof setTab === 'function') setTab('info'); } catch (e) {}
            setTimeout(() => {
                const w = document.getElementById('offWarnWrap'); if (!w) return;
                const first = w.querySelector('details.ow-row'); if (first) first.open = true;
                w.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 120);
        }
        /** 5.46.1: "from Sat 07:00Z · until Sat 17:00Z". The day name tells apart an alert the source issues once per night
         *  (e.g. a two-night NWS Cold Weather Advisory comes as two alerts with the same clock times). */
        function _owWhen(w) {
            const t = v => { const ms = Date.parse(v); return isFinite(ms) ? `${fmtDay(ms)} ${fmtHM(ms)}` : ''; };
            const a = w && w.issued ? t(w.issued) : '', b = w && w.expires ? t(w.expires) : '';
            return [a ? 'from ' + a : '', b ? 'until ' + b : ''].filter(Boolean).join(' · ');
        }
        function renderOfficialWarnings() {
            const wrap = document.getElementById('offWarnWrap'), box = document.getElementById('offWarn'), d = _owLast;
            if (!wrap || !box || !d) return;
            const src = OW_NAMES[d.source] || 'official source';
            if (d.supported === false) { wrap.hidden = true; return; }
            if (d.error) { box.innerHTML = `<div class="ow-none">Official warnings unavailable right now. Check the official weather link below.</div>`; return; }
            if (d.configured === false) { box.innerHTML = `<div class="ow-none">Official warnings from the ${escHtml(src)} are not switched on yet.</div>`; return; }
            const t = v => { const ms = Date.parse(v); return isFinite(ms) ? fmtHM(ms) : ''; };
            const list = Array.isArray(d.warnings) ? d.warnings : [];
            const upd = t(d.fetched);
            const foot = `<div class="pub-note">${escHtml(src)}${d.area ? ' · ' + escHtml(d.area) : ''}${upd ? ' · checked ' + escHtml(upd) : ''}. Warning text as published by the source.</div>`;
            if (!list.length) { box.innerHTML = `<div class="ow-none">✅ No warnings in force for this area.</div>` + foot; return; }
            box.innerHTML = list.map(w => {
                const when = _owWhen(w);
                const sub = [w.local, when].filter(Boolean).join(' · ');
                const body = w.text ? `<div class="ow-text">${escHtml(w.text)}</div>` : '';
                return `<details class="ow-row"${body ? '' : ' open'}><summary><span class="pub-ico" aria-hidden="true">⚠️</span><span class="pub-txt"><span class="pub-title">${escHtml(w.title || 'Warning')}</span>${sub ? `<span class="pub-sub">${escHtml(sub)}</span>` : ''}</span></summary>${body}</details>`;
            }).join('') + foot;
        }
        function renderMagVar(d) {
            const el = document.getElementById('infoMagVar');
            if (!el) return;
            const v = d ? d.magnetic_variation : null;
            if (v == null || v === '' || !isFinite(Number(v))) { el.textContent = 'Not published'; el.style.color = 'var(--sub-text)'; el.title = 'No variation in the airport data: crosswinds use the true wind'; return; }
            const n = Number(v);
            el.textContent = n === 0 ? '0°' : `${Math.abs(n)}° ${n > 0 ? 'E' : 'W'}`;
            el.style.color = ''; el.title = '';
        }

        function renderInfo(d) {
            document.getElementById('infoName').innerText   = d.name;
            document.getElementById('infoLoc').innerText    = `${d.city || ''}, ${d.country || ''} (${d.icao})`;
            document.getElementById('infoCodes').innerText  = `${d.icao} / ${d.iata || '--'}`;
            document.getElementById('infoElev').innerText   = `${d.elevation_ft} ft`;
            document.getElementById('infoCoords').innerText = `${d.latitude.toFixed(4)}, ${d.longitude.toFixed(4)}`;
            try { renderMagVar(d); renderAirportPubs(d); } catch (e) { console.warn('[info] publications', e); }
            try { if (!_owLast || _owLast.icao !== String(d.icao || '').toUpperCase() || Date.now() - (_owLast.at || 0) > 300000) loadOfficialWarnings(d.icao, d.latitude, d.longitude); } catch (e) { console.warn('[info] warnings', e); }
            const n = _getAtmoNumbers(d);
            const paEl = document.getElementById('calcPA'), daEl0 = document.getElementById('calcDA'), isaEl = document.getElementById('calcISA');
            const na = (el, why) => { el.innerText = '—'; el.style.color = 'var(--sub-text)'; el.title = why; };
            if (n && n.pa != null) { paEl.innerText = `${n.pa} ft`; paEl.style.color = ''; paEl.title = ''; } else na(paEl, 'No altimeter setting in the METAR');
            if (n && n.da != null) {
                daEl0.innerText = `${n.da} ft`; daEl0.title = '';
                isaEl.innerText = `${n.isaDev >= 0 ? '+' : ''}${n.isaDev}°C`; isaEl.style.color = ''; isaEl.title = '';
                checkDAWarning(n.da, n.elev);
            } else { const why = n && n.pa != null ? 'No temperature in the METAR' : 'No altimeter setting in the METAR'; na(daEl0, why); na(isaEl, why); }

            updateSunDisplay();
            const sunEl = document.getElementById('infoSun');
            sunEl.style.cursor = "pointer"; sunEl.style.textDecoration = "underline"; sunEl.style.textDecorationColor = "#555";
            sunEl.title = "Tap to switch UTC / Local"; sunEl.onclick = toggleSunFormat;
            let helper = document.getElementById('sunHelper');
            if (!helper) {
                helper = document.createElement('div'); helper.id = 'sunHelper';
                helper.style.cssText = 'font-size:12px;color:var(--sub-text);margin-top:4px;font-style:italic;';
                sunEl.parentElement.appendChild(helper);
            }
            helper.innerText = "(Tap time to toggle UTC / Local)";
            const sData   = getSunTimes(d.latitude, d.longitude);
            const today   = new Date();
            // Exact instants (ms) of today's UTC-day sunrise / sunset: rawRise / rawSet are fractional UTC hours that can be
            // negative or above 24 (Asia / Australia / US West), so setUTCHours() (drops minutes, wraps the day) is not used.
            const dayStart = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
            const riseDate = new Date(dayStart + Math.round(sData.rawRise * 3600000));
            const setDate  = new Date(dayStart + Math.round(sData.rawSet * 3600000));
            stationSunTimes = { sunrise: riseDate, sunset: setDate, rawRise: sData.rawRise, rawSet: sData.rawSet };
            if (tafDataCache && tafDataCache.length > 0) {
                const _ts = tafDataCache.map(f => new Date(f.start_time.dt).getTime()).filter(isFinite), _te = tafDataCache.map(f => new Date(f.end_time.dt).getTime()).filter(isFinite);
                if (_ts.length && _te.length) updateTafSkyGradient(new Date(Math.min(..._ts)), new Date(Math.max(..._te)));
            }
        }

        function checkDAWarning(da, elev) {
            const daEl = document.getElementById('calcDA');
            if (da > elev + 2000) { daEl.style.color = "var(--warn)"; daEl.innerHTML = `${da} ft ⚠️`; }
            else { daEl.style.color = "var(--text)"; }
        }

        // ── Opens formula-modal with dynamic title + body ─────────────────
        function showMetarCardDetail(card) {
            const sep = () => '<div style="height:1px;background:#1e1e1e;margin:10px 0;"></div>';
            const div = (html, style='') => `<div style="${style}">${html}</div>`;
            const sky = (code, oktas, desc, color) =>
                `<div style="display:flex;align-items:baseline;gap:10px;padding:7px 0;border-bottom:1px solid #1e1e1e;">
                    <span style="font-family:'SF Mono',monospace;font-size:13px;font-weight:800;color:${color};min-width:36px;">${code}</span>
                    <span style="font-size:12px;color:var(--sub-text);min-width:80px;">${oktas}</span>
                    <span style="font-size:12px;color:#ccc;">${desc}</span>
                </div>`;

            switch (card) {

                case 'wind':
                    _openInfoModal('Wind', `
                        ${_iRow('Format', 'DDD/SSkt  or  VRB/SSkt')}
                        ${_iRow('DDD', 'True direction wind is coming FROM (°)')}
                        ${_iRow('SS', 'Speed in knots (kt)')}
                        ${_iRow('Gust', 'e.g. 28015G28KT = 150° at 15kt gusting 28kt')}
                        ${_iRow('VRB', 'Variable direction — light wind (ICAO: ≤ 3 kt, or variation ≥ 180°; US: ≤ 6 kt)')}
                        ${_iRow('CALM', '00000KT — no significant wind')}
                        ${sep()}
                        ${div('Wind in a METAR is <b style="color:#fff;">True north</b>. On the ground, ATC uses <b style="color:#fff;">magnetic</b>. Apply mag variation to align with your runway heading.', 'font-size:12px;color:var(--sub-text);line-height:1.7;')}
                        ${_iNote('The POH demonstrated crosswind is not a limit; set your own personal maximum.')}
                    `); break;

                case 'vis':
                    _openInfoModal('Visibility', `
                        ${_iRow('P6SM', 'Prevailing vis > 6 statute miles (US)')}
                        ${_iRow('SM', 'Statute miles — used in US & Canada')}
                        ${_iRow('m', 'Meters — used internationally (ICAO)')}
                        ${_iRow('9999', '10 km or more (ICAO standard ceiling)')}
                        ${sep()}
                        ${div('<b style="color:#fff;font-size:12px;">VFR FLIGHT CATEGORY THRESHOLDS</b>', 'font-size:12px;margin-bottom:4px;')}
                        ${_iRow('VFR',  '> 5 SM',  'var(--success)')}
                        ${_iRow('MVFR', '3 – 5 SM',  'var(--mvfr)')}
                        ${_iRow('IFR',  '1 – 3 SM',  'var(--danger)')}
                        ${_iRow('LIFR', '< 1 SM',  'var(--lifr)')}
                        ${sep()}
                        ${_iNote('Prevailing visibility is the greatest distance seen over at least half the horizon. RVR (Runway Visual Range) may supplement this for low-vis approaches.')}
                    `); break;

                case 'ceil':
                    _openInfoModal('Sky Cover & Ceiling', `
                        ${div('<b style="color:#fff;font-size:12px;">SKY COVER CODES (OKTAS = eighths of sky)</b>', 'font-size:12px;margin-bottom:2px;')}
                        ${sky('SKC', '0 / 8', 'Sky clear — human observer. No clouds.', 'var(--success)')}
                        ${sky('CLR', '0 / 8', 'Clear below 12,000 ft — automated station.', 'var(--success)')}
                        ${sky('FEW', '1–2 / 8', 'Few clouds. VFR maintained. Not a ceiling.', '#30d158')}
                        ${sky('SCT', '3–4 / 8', 'Scattered. Sky 3–4 eighths covered. Not a ceiling.', '#ff9f0a')}
                        ${sky('BKN', '5–7 / 8', 'Broken. More sky covered than not — IS a ceiling.', 'var(--danger)')}
                        ${sky('OVC', '8 / 8', 'Overcast. Total coverage — always a ceiling.', '#ff453a')}
                        ${sky('VV',  '—', 'Vertical visibility into obscured sky (fog/smoke/dust).', '#8e8e93')}
                        ${sep()}
                        ${div('<b style="color:#fff;">What is a Ceiling?</b><br>The lowest <b style="color:var(--danger);">BKN</b> or <b style="color:#ff453a;">OVC</b> layer, or a VV obscuration. FEW and SCT are <em>not</em> ceilings. Altitude is in hundreds of feet <b style="color:#fff;">AGL</b>.', 'font-size:12px;color:var(--sub-text);line-height:1.7;')}
                        ${sep()}
                        ${div('<b style="color:#fff;font-size:12px;">CEILING FLIGHT CATEGORIES</b>', 'font-size:12px;margin-bottom:4px;')}
                        ${_iRow('VFR',  '> 3,000 ft AGL',  'var(--success)')}
                        ${_iRow('MVFR', '1,000 – 3,000 ft', 'var(--mvfr)')}
                        ${_iRow('IFR',  '500 – 1,000 ft',   'var(--danger)')}
                        ${_iRow('LIFR', '< 500 ft AGL',     'var(--lifr)')}
                        ${_iNote('Both ceiling AND visibility determine flight category — whichever gives the lower category wins.')}
                    `); break;

                case 'alt':
                    _openInfoModal('Altimeter Setting', `
                        ${_iRow('QNH (hPa/mb)', 'Sea-level pressure — ICAO standard')}
                        ${_iRow('A (inHg)', 'US format — e.g. A2992 = 29.92 inHg')}
                        ${_iRow('Standard ATM', '1013.25 hPa / 29.92 inHg')}
                        ${sep()}
                        ${div('<b style="color:#fff;">Why it matters:</b> Setting QNH makes your altimeter read altitude <b style="color:#fff;">above mean sea level (MSL)</b>. Terrain on your chart is also in MSL — so a correct altimeter setting keeps terrain clearance accurate.', 'font-size:12px;color:var(--sub-text);line-height:1.7;')}
                        ${sep()}
                        ${_iRow('High → low QNH', 'Not reset: altimeter reads higher than true altitude (you are lower)', 'var(--warn)')}
                        ${_iRow('Low → high QNH', 'Not reset: altimeter reads lower than true altitude (you are higher)', 'var(--success)')}
                        ${sep()}
                        ${div('📌 <b style="color:#fff;">"High to Low, Look Out Below"</b> — flying into lower QNH without resetting means you are <em>lower</em> than your altimeter shows.', 'font-size:12px;color:var(--sub-text);line-height:1.7;')}
                        ${_iNote('Pressure altitude (PA) uses standard 1013.25 hPa and is used for density altitude and performance calculations — see the E6B tool.')}
                    `); break;

                case 'wx': {
                    _openInfoModal('Present Weather', `
                        ${div('<b style="color:#fff;font-size:12px;">INTENSITY PREFIX</b>', 'font-size:12px;margin-bottom:4px;')}
                        ${_iRow('–  (light)', 'Below moderate intensity')}
                        ${_iRow('(none)', 'Moderate — default when no prefix')}
                        ${_iRow('+  (heavy)', 'Heavy intensity', 'var(--danger)')}
                        ${_iRow('VC', 'In the vicinity — 5 to 10 SM from airport')}
                        ${sep()}
                        ${div('<b style="color:#fff;font-size:12px;">PHENOMENA</b>', 'font-size:12px;margin-bottom:4px;')}
                        ${_iRow('RA', 'Rain')}
                        ${_iRow('SN', 'Snow', '#85B7EB')}
                        ${_iRow('DZ', 'Drizzle')}
                        ${_iRow('GR / GS', 'Hail / Small hail (graupel)', 'var(--warn)')}
                        ${_iRow('TS', 'Thunderstorm — e.g. +TSRA = heavy TS/rain', 'var(--danger)')}
                        ${_iRow('SH', 'Shower descriptor — e.g. SHRA = rain showers')}
                        ${_iRow('FG', 'Fog — vis < 1,000 m', 'var(--warn)')}
                        ${_iRow('BR', 'Mist — visibility 1,000 m to 5,000 m (US: 5/8 SM to less than 7 SM)')}
                        ${_iRow('HZ', 'Haze — dry visibility reduction')}
                        ${_iRow('FZ', 'Freezing descriptor — e.g. FZRA = freezing rain', 'var(--warn)')}
                        ${_iRow('BLSN', 'Blowing snow')}
                        ${_iRow('NSW', 'No significant weather at this time')}
                        ${_iNote('Groups are concatenated: RASN = rain and snow. Descriptors (FZ, SH, TS, BL…) always precede the phenomenon.')}
                    `);
                    break;
                }

                case 'temp': {
                    const t = lastMetarObj?.temperature?.value;
                    const d = lastMetarObj?.dewpoint?.value;
                    const spread = (t != null && d != null) ? +(t - d).toFixed(1) : null;
                    const rh = (t != null && d != null)
                        ? Math.round(100 * Math.exp((17.625*d)/(243.04+d)) / Math.exp((17.625*t)/(243.04+t)))
                        : null;
                    const spreadColor = spread != null ? (spread <= 2 ? 'var(--danger)' : spread <= 4 ? 'var(--warn)' : 'var(--success)') : '#fff';
                    _openInfoModal('Temperature & Dewpoint', `
                        ${_iRow('Temperature (OAT)', t != null ? `${t}°C  /  ${Math.round(t*1.8+32)}°F` : '--')}
                        ${_iRow('Dewpoint', d != null ? `${d}°C  /  ${Math.round(d*1.8+32)}°F` : '--')}
                        ${_iRow('Spread (T − Dp)', spread != null ? `${spread}°C` : '--', spreadColor)}
                        ${_iRow('Rel. Humidity', rh != null ? `${rh}%` : '--')}
                        ${sep()}
                        ${div('<b style="color:#fff;font-size:12px;">CLOUD BASE ESTIMATE (rule of thumb)</b>', 'font-size:12px;margin-bottom:4px;')}
                        ${div('Cloud base ≈ Spread ÷ 2.5 × 1,000 ft AGL<br>' + (spread != null ? `→ ${spread}°C spread ≈ <b style="color:var(--accent);">${Math.round(spread/2.5*1000).toLocaleString()} ft AGL</b>` : '(load an airport for a live estimate)'), 'font-size:12px;color:var(--sub-text);font-family:\'SF Mono\',monospace;line-height:1.8;background:#111;padding:10px 14px;border-radius:8px;margin:8px 0;')}
                        ${sep()}
                        ${div('<b style="color:#fff;font-size:12px;">SPREAD WARNINGS</b>', 'font-size:12px;margin-bottom:4px;')}
                        ${_iRow('≤ 2°C spread', 'Fog / low cloud imminent — monitor closely', 'var(--danger)')}
                        ${_iRow('≤ 4°C spread', 'High humidity, possible visibility reduction', 'var(--warn)')}
                        ${_iRow('OAT ≤ 0°C + moisture', 'Structural icing possible', 'var(--warn)')}
                        ${_iNote('Dewpoint is the temperature at which the air reaches saturation (RH = 100%) and condensation begins. When OAT = Dp, you are in cloud or fog.')}
                    `);
                    break;
                }
            }
        }

        function _openInfoModal(title, bodyHTML) {
            const modal = document.getElementById('formula-modal');
            const sheet = document.getElementById('formula-modal-sheet');
            const body  = document.getElementById('formula-modal-body');
            if (!modal || !sheet || !body) return;
            body.innerHTML = '<div style="font-size:16px;font-weight:800;color:#fff;margin-bottom:14px;padding-right:32px;">'
                           + title + '</div>' + bodyHTML;
            modal.style.display = 'flex';
            sheet.getBoundingClientRect();
            sheet.style.transform = 'translateY(0)';
        }

        // PA needs the altimeter setting; ISA dev and DA also need the temperature. Missing → null (shown as —).
        function _getAtmoNumbers(st) {
            st = st || stationData;
            if (!st) return null;
            const elev = st.elevation_ft, temp = currentMetar.temp;
            if (currentMetar.alt == null) return { elev, temp, pa: null, da: null };
            let qnhHpa = currentMetar.alt;
            if (currentMetar.altUnit === 'inHg') qnhHpa = currentMetar.alt * 33.8639;
            const dev = +(1013.25 - qnhHpa).toFixed(2);
            const pa = Math.round(pressureAltitudeFt(elev, qnhHpa)), correction = pa - Math.round(elev), isaTemp = +(15 - (2 * pa / 1000)).toFixed(1);
            const base = { elev, temp, qnhHpa: +qnhHpa.toFixed(2), qnhRaw: currentMetar.alt, unit: currentMetar.altUnit, dev, correction, pa, isaTemp };
            if (temp == null) return { ...base, isaDev: null, daDiff: null, da: null };
            const isaDev = Math.round(temp - isaTemp), daDiff = Math.round(120 * (temp - isaTemp));
            return { ...base, isaDev, daDiff, da: Math.round(pa + daDiff) };
        }

        function _iRow(label, value, color) {
            return '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:8px 0;border-bottom:1px solid #2a2a2a;">'
                 + '<div style="font-size:12px;color:var(--sub-text);">' + label + '</div>'
                 + '<div style="font-size:13px;font-weight:700;color:' + (color||'#fff') + ';font-family:\'SF Mono\',monospace;">' + value + '</div></div>';
        }
        function _iFormula(lines) {
            return '<div style="background:#111;border-radius:8px;padding:10px 14px;font-size:12px;'
                 + 'font-family:\'SF Mono\',monospace;color:var(--accent);line-height:1.9;margin:12px 0;white-space:pre;">' + lines + '</div>';
        }
        function _iResult(label, value, color) {
            return '<div style="display:flex;justify-content:space-between;align-items:center;'
                 + 'background:rgba(10,132,255,0.08);border:1px solid rgba(10,132,255,0.2);'
                 + 'border-radius:10px;padding:12px 16px;margin-top:14px;">'
                 + '<div style="font-size:12px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.5px;">' + label + '</div>'
                 + '<div style="font-size:22px;font-weight:800;color:' + (color||'var(--accent)') + ';font-family:\'SF Mono\',monospace;">' + value + '</div></div>';
        }
        function _iNote(html) {
            return '<div style="font-size:12px;color:var(--sub-text);margin-top:10px;line-height:1.6;">' + html + '</div>';
        }

        function showPADetail() {
            const n = _getAtmoNumbers();
            if (!n) { if (typeof showToast === 'function') showToast('Load an airport first'); return; }
            if (n.pa == null) { if (typeof showToast === 'function') showToast('No altimeter setting in the METAR'); return; }
            const s = n.dev >= 0 ? '+' : '', cs = n.correction >= 0 ? '+' : '';
            _openInfoModal('Pressure Altitude',
                _iRow('Field Elevation', n.elev + ' ft') +
                _iRow('QNH', (n.unit === 'inHg' ? n.qnhRaw + ' inHg / ' : '') + n.qnhHpa + ' hPa') +
                _iRow('Standard Pressure', '1013.25 hPa') +
                _iRow('QNH Deviation', s + n.dev + ' hPa') +
                '<div style="margin-top:14px;font-size:12px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.5px;">Formula</div>' +
                _iFormula('PA = Elevation + 145366.45 x (1 - (QNH / 1013.25) ^ 0.190284)\nPA = ' + n.elev + ' ' + cs + n.correction + ' (QNH ' + n.qnhHpa + ')') +
                _iResult('Pressure Altitude', n.pa + ' ft') +
                _iNote('About +30 ft for each 1 hPa below standard and -30 ft for each 1 hPa above, near sea level.'));
        }

        function showDADetail() {
            const n = _getAtmoNumbers();
            if (!n) { if (typeof showToast === 'function') showToast('Load an airport first'); return; }
            if (n.da == null) { if (typeof showToast === 'function') showToast(n.pa == null ? 'No altimeter setting in the METAR' : 'No temperature in the METAR'); return; }
            const is = n.isaDev >= 0 ? '+' : '', ds = n.daDiff >= 0 ? '+' : '';
            const daColor = n.da > n.elev + 2000 ? 'var(--warn)' : 'var(--accent)';
            _openInfoModal('Density Altitude',
                _iRow('Pressure Altitude', n.pa + ' ft') +
                _iRow('ISA Temp at PA', n.isaTemp + '\u00b0C') +
                _iRow('Actual OAT', n.temp + '\u00b0C') +
                _iRow('ISA Deviation', is + n.isaDev + '\u00b0C', n.isaDev > 0 ? 'var(--warn)' : '#32d74b') +
                '<div style="margin-top:14px;font-size:12px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.5px;">Formula</div>' +
                _iFormula('ISA Temp = 15 - (2 x PA / 1000)\n        = 15 - (2 x ' + n.pa + ' / 1000) = ' + n.isaTemp + 'C\n\nDA = PA + 120 x (OAT - ISA)\nDA = ' + n.pa + ' + 120 x (' + n.temp + ' - ' + n.isaTemp + ')\nDA = ' + n.pa + ' ' + ds + n.daDiff) +
                _iResult('Density Altitude', n.da + ' ft', daColor) +
                _iNote(n.isaDev > 0
                    ? 'ISA+' + n.isaDev + '\u00b0C warmer than standard \u2014 less dense air, performance degraded.'
                    : 'ISA' + n.isaDev + '\u00b0C cooler than standard \u2014 denser air, better performance.'));
        }

        function showISADetail() {
            const n = _getAtmoNumbers();
            if (!n) { if (typeof showToast === 'function') showToast('Load an airport first'); return; }
            if (n.da == null) { if (typeof showToast === 'function') showToast(n.pa == null ? 'No altimeter setting in the METAR' : 'No temperature in the METAR'); return; }
            const s = n.isaDev >= 0 ? '+' : '';
            const color = n.isaDev > 5 ? 'var(--warn)' : n.isaDev < -5 ? '#0a84ff' : '#32d74b';
            _openInfoModal('ISA Deviation',
                _iRow('Pressure Altitude', n.pa + ' ft') +
                _iRow('Actual OAT', n.temp + '\u00b0C') +
                '<div style="margin-top:14px;font-size:12px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.5px;">Formula</div>' +
                _iFormula('ISA Temp = 15 - (2 x PA / 1000)\n        = 15 - (2 x ' + n.pa + ' / 1000)\n        = ' + n.isaTemp + 'C\n\nISA Dev = OAT - ISA Temp\n        = ' + n.temp + ' - ' + n.isaTemp + ' = ' + s + n.isaDev + 'C') +
                _iResult('ISA Deviation', s + n.isaDev + '\u00b0C', color) +
                _iNote('ISA: 15\u00b0C at sea level, -2\u00b0C per 1,000 ft.<br>' +
                    (n.isaDev > 0 ? 'ISA+' + n.isaDev + ' \u2014 warmer than standard. Higher DA, reduced performance.'
                    : n.isaDev < 0 ? 'ISA' + n.isaDev + ' \u2014 cooler than standard. Denser air, better performance.'
                    : 'ISA+0 \u2014 exactly standard conditions.')));
        }
