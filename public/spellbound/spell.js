/* METAR GO, theme "Spellbound" (5.71.0): everything that moves or is drawn by code. Loaded together with look.css, only for users who
   have the feature "spellbound" and picked the theme. Vanilla JS, no build step.
   The app says what happens with spellTell('metar' | 'taf' | 'tab' | ...) (app.js, theme engine); hear() below answers. Without the theme nothing here runs.
   It only reads the app's own data (lastMetarObj, stationData, currentWind ...) and never changes a figure: a drawing may fail, the numbers stay.

   1 Helpers   2 Reading the reports   3 The hall behind the app   4 Title and seal   5 The film and the arrival   6 Things that fly
   7 What the app tells   8 Putting the theme on and taking it off   9 At a start */
(() => {
  'use strict';
  const S = window.SPELL = {}, IMG = '/spellbound/img/', V = '?v=' + window.APP_VERSION;

  /* ================================================================ 1  HELPERS */
  const $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)], id = n => document.getElementById(n), clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, wait = ms => new Promise(r => setTimeout(r, ms));
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } };
  const media = q => !!(window.matchMedia && window.matchMedia(q).matches), reduced = () => media('(prefers-reduced-motion: reduce)'), still = () => reduced() || get('efb_spell_hall') === 'still';
  const make = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const seal = (c, big) => `<img src="${IMG}seal${big ? '' : '-s'}-${c}.webp" alt="" draggable="false">`, CAT = /^(VFR|MVFR|IFR|LIFR)$/;
  const pic = (w = innerWidth, h = innerHeight) => w > h ? 'w-' : '';
  let on = false;      // the theme is worn

  /* weather signs as line drawings in a box of 100 x 100 (the hall's brass ring carries the same ones, see hall.js) */
  const CLOUD = 'M27 62C15 62 9 54 9 46S17 31 28 32C31 20 41 14 52 15 64 15 73 23 75 33 86 32 93 39 93 48S86 62 76 62Z ';
  const SIGN = {
    sun: 'M50 33A17 17 0 1 1 49.9 33Z' + [...Array(8)].map((_, i) => { const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a); return `M${(50 + c * 26).toFixed(1)} ${(50 + s * 26).toFixed(1)}L${(50 + c * 42).toFixed(1)} ${(50 + s * 42).toFixed(1)}`; }).join(''),
    moon: 'M60 12A39 39 0 1 0 87 67 33 33 0 0 1 60 12Z M76 20L78.5 27.5 86 30 78.5 32.5 76 40 73.5 32.5 66 30 73.5 27.5Z', cloud: 'M27 76C15 76 9 68 9 60S17 45 28 46C31 34 41 28 52 29 64 29 73 37 75 47 86 46 93 53 93 62S86 76 76 76Z',
    rain: CLOUD + 'M28 70L22 86 M45 70L36 94 M62 70L56 86 M78 70L70 92', storm: CLOUD + 'M54 62L41 78H54L44 96 M27 70L22 82 M76 70L70 82', snow: CLOUD + 'M27 70V86 M20 74L34 82 M34 74L20 82 M51 76V92 M44 80L58 88 M58 80L44 88 M75 70V86 M68 74L82 82 M82 74L68 82',
    fog: 'M12 28Q24 20 36 28T60 28 84 28 M20 44Q32 36 44 44T68 44 90 44 M10 60Q22 52 34 60T58 60 82 60 M22 76Q34 68 46 76T70 76 88 76', wind: 'M8 38H60C76 38 78 15 62 15 52 15 49 26 57 29 M8 53H76C95 53 96 82 77 82 65 82 63 69 72 66 M8 68H42C55 68 55 88 43 88 36 88 34 81 39 78',
    star: 'M50 8L57 43 92 50 57 57 50 92 43 57 8 50 43 43Z', plane: 'M50 8C54 8 56 14 56 24V36L92 58V66L56 55V76L67 85V91L50 86 33 91V85L44 76V55L8 66V58L44 36V24C44 14 46 8 50 8Z'
  };
  const sign = n => `<svg class="sp-sign" viewBox="0 0 100 100" aria-hidden="true"><path pathLength="1" d="${SIGN[n]}"/></svg>`;

  /* ================================================================ 2  READING THE REPORTS */
  /* height of the sun over the horizon in degrees (good to about half a degree, plenty for the light in the hall) */
  function sunUp(lat, lon, ms) {
    const r = Math.PI / 180, d = ms / 86400000 + 2440587.5 - 2451545, g = (357.529 + .98560028 * d) * r, l = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = 23.439 * r;
    const dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), h = (280.46062 + 360.98564737 * d + lon) * r - ra;
    return Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(h)) / r;
  }
  const phaseAt = (ms, st) => { const la = st && st.latitude, lo = st && st.longitude; if (la == null || lo == null || !isFinite(la) || !isFinite(lo)) { const h = new Date(ms).getHours(); return h < 6 || h > 18 ? 'night' : 'day'; } const u = sunUp(+la, +lo, ms); return u < -7.5 ? 'night' : u < 6.5 ? 'dusk' : 'day'; };
  const flat = u => String(u || '').toLowerCase().replace(/[\s/_-]/g, ''), kt = (v, u) => v == null ? 0 : ['ms', 'mps'].includes(flat(u)) ? v * 1.94384 : ['kmh', 'kph'].includes(flat(u)) ? v / 1.852 : v, miles = (v, u) => v == null ? 10 : flat(u) === 'm' ? v / 1609.34 : flat(u) === 'km' ? v / 1.60934 : v;      // at a start this file runs before the app's own helpers are there
  /* a METAR, or one line of a TAF, in the few numbers the hall needs */
  function reading(m, units) {
    const u = units || m.units || {}, cl = (m.clouds || []).filter(c => c && ['FEW', 'SCT', 'BKN', 'OVC', 'VV'].includes(c.type)), order = ['FEW', 'SCT', 'BKN', 'OVC', 'VV'], top = cl.reduce((a, c) => order.indexOf(c.type) > order.indexOf(a) ? c.type : a, ''), low = cl.filter(c => /BKN|OVC|VV/.test(c.type) && c.altitude != null).map(c => c.altitude * 100), dir = m.wind_direction && m.wind_direction.value;
    return { wind: [typeof dir === 'number' ? dir : 0, Math.round(kt(m.wind_speed && m.wind_speed.value, u.wind_speed))], sm: miles(m.visibility && m.visibility.value, u.visibility), base: low.length ? Math.min(...low) : null, cover: top === 'VV' ? 'OVC' : top || 'CLR', wx: (m.wx_codes || []).map(w => (w && w.repr) || '').join(' ') };
  }
  /* the picture that stands in for the living hall: storm, snow, fog, rain; by a clear or half clear sky the time of day */
  const skyName = r => /TS/.test(r.wx) ? 'storm' : /SN/.test(r.wx) ? 'snow' : r.sm < 3 && /FG|BR|HZ/.test(r.wx) ? 'fog' : /RA|DZ|SH/.test(r.wx) ? 'rain' : r.phase !== 'night' ? r.phase : r.cover === 'CLR' ? 'clear' : 'few';
  const station = () => { try { return stationData || null; } catch (e) { return null; } }, metar = () => { try { return lastMetarObj && lastMetarObj.raw ? lastMetarObj : null; } catch (e) { return null; } };
  const say = r => r.wx ? wxWords(r.wx.split(' ')[0]) : { CLR: 'clear sky', FEW: 'a few clouds', SCT: 'scattered clouds', BKN: 'broken clouds', OVC: 'overcast' }[r.cover];
  const cap = t => t ? t[0].toUpperCase() + t.slice(1) : t;

  /* what this phone saved at the last start: {icao, st: station, m: METAR}, read before the app replaces it */
  const saved = icao => { const one = t => { try { return JSON.parse(get(`cache_/api/weather?type=${t}&station=${icao}`)).data || null; } catch (e) { return null; } }; return icao ? { icao, st: one('station'), m: one('metar') } : null; };
  const ageOf = m => { const t = m && m.time ? Date.parse(m.time.dt) : NaN; return isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 60000)) : null; }, old = n => n == null ? '' : n < 60 ? `${n} min old` : `${Math.floor(n / 60)} h ${n % 60} min old`;

  /* ================================================================ 3  THE HALL BEHIND THE APP */
  let stage, show = null, sky = null;
  function build() {
    if (stage) return stage; stage = make('div', 'no-hall', '<img class="poster" alt="" draggable="false"><canvas class="hall"></canvas><div class="veil"></div>'); stage.id = 'spellStage'; stage.setAttribute('aria-hidden', 'true'); document.body.prepend(stage);
    const p = $('.poster', stage); p.onload = () => p.classList.add('on'); addEventListener('resize', () => { if (on) poster(); }); return stage;
  }
  function poster() { const n = `${IMG}still-${pic()}${sky ? skyName(sky) : 'clear'}.webp`, p = $('.poster', stage); if (stage.classList.contains('live') || p.dataset.n === n) return; p.dataset.n = n; p.src = n; }
  /* the sky of a reading on the ceiling, over s seconds */
  function shine(r, s) { sky = r; build(); stage.classList.toggle('bright', r.phase === 'day'); if (show && window.Spell) show.setLook(window.Spell.lookFor(r), s); poster(); }
  const now = () => { const m = metar(); return m ? { ...reading(m), phase: phaseAt(Date.now(), station()) } : null; };
  /* hall.js is there (its last line calls this): build the living hall. At a start with a film it plays; else it stands behind the app straight away. */
  S.hall = () => {
    if (show || !window.Spell || still() || (!on && !(L && L.on))) return; build(); const c = $('.hall', stage), H = window.Spell; show = new H.Show(stage, c); if (sky) show.look = show.from = show.to = H.lookFor(sky);
    show.on = { time: t => say4(t), leave: () => arrive(), state: m => { if (m === 'app') { if (show.live) stage.classList.add('live'); over(); } }, fail: why => { stage.classList.remove('live'); stage.classList.add('no-hall'); poster(); failed(why); }, back: () => { stage.classList.add('live'); stage.classList.remove('no-hall'); } };
    show.ready.then(ok => { if (!ok) return; stage.classList.remove('no-hall'); if (!(L && L.on && !L.shown)) { show.rest(); return; } L.shown = true; film(L.len !== 'full', L.ready, () => L.end()); });
  };
  /* the theme was picked in Settings: hall.js and its data come now */
  function fetchHall() { if (show || still() || window.Spell || fetchHall.asked) { if (show) show.pause(false); else S.hall(); return; } fetchHall.asked = true; for (const n of ['hall-data.js', 'hall.js']) { const e = make('script'); e.async = false; e.src = '/spellbound/' + n + V; e.onerror = () => { fetchHall.asked = false; e.remove(); }; document.head.append(e); } }

  /* ================================================================ 4  TITLE AND SEAL over the sheet: airport, report time, flight category */
  const ON_TABS = ['metar', 'taf', 'weather'], tabName = () => { const e = $('.view-section.active'); return e ? e.id.slice(4) : ''; };
  let place, aheadOf = null;      // aheadOf: the forecast hour the candle shows instead of the report
  const nice = n => { n = String(n || '').trim().replace(/\s*\/\s*/g, ' ').replace(/\s+/g, ' '); if (n === n.toUpperCase()) n = n.toLowerCase().replace(/(^|[\s\-'.(])([a-z])/g, (m, a, b) => a + b.toUpperCase()); n = n.replace(/\bInternational\b|\bIntl\b/i, 'Intl').replace(/\s+(Airport|Arpt|Aerodrome)$/i, ''); return n.replace(/-/g, '\u2060-\u2060'); };
  function title() {
    const box = id('content-scroll'); if (!box) return; if (!place) { place = make('div', '', '<div><h2></h2><p></p></div><button type="button" class="sp-seal"></button>'); place.id = 'spellPlace'; $('button', place).addEventListener('click', () => { if (typeof openCompare === 'function') openCompare(); }); }
    if (place.parentElement !== box) box.prepend(place); const t = tabName(); place.hidden = !ON_TABS.includes(t); if (place.hidden) return;
    const m = metar(), st = station(), icao = (id('icao') && id('icao').value || '').trim().toUpperCase(), h = $('h2', place), p = $('p', place), cat = aheadOf ? aheadOf.cat : m && CAT.test(m.flight_rules) ? m.flight_rules : '';
    const name = st && st.icao && icao && st.icao !== icao ? icao : nice(st && st.name) || icao; if (h.textContent !== name) h.textContent = name; h.classList.toggle('long', name.length > 26);
    const age = ageOf(m); p.textContent = aheadOf ? aheadOf.text : !m ? '' : age == null ? 'Report' : `Report ${fmtHM(Date.parse(m.time.dt))}, ${old(age)}`; p.classList.toggle('old', !aheadOf && age > 60); setSeal($('.sp-seal', place), cat);
  }
  function setSeal(b, cat) { if ((b.dataset.c || '') === cat) return false; b.dataset.c = cat; b.innerHTML = cat ? seal(cat, true) : ''; b.setAttribute('aria-label', cat ? `${cat}. Compare airports` : 'Compare airports'); return true; }

  /* ================================================================ 5  THE FILM AND THE ARRIVAL
     A spark is struck, flies down the hall, lights the candles bay by bay and wakes the brass globe; the lettering is drawn in light, then
     the hall opens onto the app: the header drops, the ribbons unroll, the sheet settles, the seal is stamped. */
  const L = window.__startFilm && window.__startFilm.id === 'spellbound' ? window.__startFilm : null, root = document.documentElement; let said = null, done = null, first = null;      // first: the saved report the film starts with
  function film(short, open, end) {
    if (!said) { said = make('div', '', `<p class="tells" aria-hidden="true"></p><p class="ver">Version ${window.APP_VERSION}</p><button type="button" class="skip">Skip</button>`); said.id = 'spellWords'; said.addEventListener('click', () => show && show.skip()); }
    document.body.append(said); said.classList.remove('say'); done = end; const b = id('launchScreen'); if (b) b.classList.add('lit'); root.classList.remove('spell-intro'); root.classList.add('spell-film'); stage.classList.add('live'); show.open = false; if (open) show.release(); show.play(short);
  }
  /* near the end: whose sky this is. The app's own word lists are there by now; without them the film stays silent. */
  function say4(t) { if (!said || t < window.Spell.FILM.dur - 1.75 || said.classList.contains('say')) return; tells(); said.classList.add('say'); }
  function tells() {
    const e = said && $('.tells', said), m = metar() || (first && first.m), st = metar() ? station() : first && first.st, r = metar() ? now() : first && first.r; if (!e) return; e.textContent = ''; if (!m || !r || typeof wxWords !== 'function') return;
    e.append(nice(st && st.name) || m.station || first && first.icao || ''); e.append(make('br')); e.append(`${cap(say(r))}, ${r.wind[1] ? `wind ${r.wind[1]} knots` : 'no wind'}`); const a = ageOf(m); if (a > 60) { e.append(make('br')); e.append(`Report ${old(a)}`); }
  }
  function arrive() { if (!root.classList.contains('spell-film')) return; root.classList.remove('spell-film'); if (said) said.classList.remove('say'); root.classList.add('spell-intro'); clearTimeout(arrive.t); arrive.t = setTimeout(() => root.classList.remove('spell-intro'), 1700); if (on) enter(260, true); }
  function over() { if (said) said.remove(); const f = done; done = null; if (f) f(); }
  function failed(why) { if (root.classList.contains('spell-film')) arrive(); over(); if (L && L.on) L.fail(why); }

  /* ================================================================ 6  THINGS THAT FLY: sparks, wand, quill, owl */
  /* a screen comes up: its sheet settles, and the seal is pressed anew. delay in ms */
  function enter(delay = 0, big) {
    const v = $('.view-section.active'), b = place && !place.hidden && $('.sp-seal', place); if (still() || !v) return; v.classList.remove('sp-enter'); void v.offsetWidth; v.classList.add('sp-enter'); setTimeout(() => v.classList.remove('sp-enter'), 900);
    if (b && big) { b.classList.remove('stamp'); b.classList.add('await'); setTimeout(() => stamp(b), delay + 360); }
  }
  function stamp(b) { if (!b || !b.firstElementChild) return; b.classList.remove('stamp', 'await'); void b.offsetWidth; b.classList.add('stamp'); }

  /* ================================================================ 7  WHAT THE APP TELLS (spellTell in app.js) */
  const TELL = {
    metar() { const r = now(), b = place && $('.sp-seal', place), was = b && b.dataset.c; aheadOf = null; if (r) shine(r, 1.2); title(); if (said && said.classList.contains('say')) tells(); if (b && place && !place.hidden && b.dataset.c !== was && !still()) stamp(b); },      // a new report is on the screen
    tab() { title(); enter(); }, pane() { title(); enter(); }, figures() { signs(); }
  };
  S.hear = (what, x) => { if (on && TELL[what]) TELL[what](x); };
  /* a sign in front of each of the four large figures; the app draws them anew with every report */
  function signs() {
    const r = now(), wx = r && r.wx; for (const box of $$('.mans')) { const L = $$('.ma-tile .ma-l', box); if (L.length !== 4 || $('.sp-sign', box)) continue; const n = ['wind', 'plane', /TS/.test(wx) ? 'storm' : /SN/.test(wx) ? 'snow' : /RA|DZ|SH/.test(wx) ? 'rain' : 'fog', !r || r.cover !== 'CLR' || !/\b(CLR|SKC|CAVOK|NSC|NCD)\b/.test(metar().raw) ? 'cloud' : r.phase === 'night' ? 'moon' : 'sun']; L.forEach((l, i) => l.insertAdjacentHTML('afterbegin', sign(n[i]))); }
  }

  /* ================================================================ 8  PUTTING THE THEME ON AND TAKING IT OFF */
  let minute = 0;
  S.wear = want => {
    if (want && getComputedStyle(document.documentElement).getPropertyValue('--spell').trim() !== '1') want = false;      // look.css is not there: leave the app in the base theme's own look
    if (want === on) { if (on) title(); return; } on = want; clearInterval(minute);
    if (!on) { if (root.classList.contains('spell-film')) failed('off'); if (show) show.pause(true); if (stage) stage.remove(); if (place) place.remove(); $$('.sp-sign').forEach(e => e.remove()); return; }
    build(); if (!stage.isConnected) document.body.prepend(stage); const r = now(); if (r) shine(r, 0); else poster(); title(); signs(); fetchHall(); minute = setInterval(() => { if (!document.hidden) title(); }, 30000);
  };

  /* ================================================================ 9  AT A START: index.html loads this file first, then hall-data.js and hall.js. The app itself is not there yet. */
  if (L) {
    const s = first = saved(L.icao), age = s && ageOf(s.m); if (s && s.m && age != null && age < 180) s.r = { ...reading(s.m), phase: phaseAt(Date.now(), s.st) }; else if (s) s.m = null;      // an older report says nothing about the sky now
    shine(s && s.r || { wind: [0, 4], sm: 10, base: null, cover: 'FEW', wx: '', phase: phaseAt(Date.now(), s && s.st) }, 0);
    L.play = { ready() { if (show) show.release(); }, skip() { if (show) show.skip(); }, stop() { if (root.classList.contains('spell-film') && show) { show.release(); show.skip(); } } };
    if (L.still) { const b = id('launchScreen'); if (b) b.prepend(make('div', 'sp-still', `<img src="${$('.poster', stage).src}" alt=""><img class="logo" src="${IMG}logo.webp" alt="METAR GO">`)); }
  }
  if (document.body && document.body.classList.contains('theme-spellbound')) S.wear(true);
})();
