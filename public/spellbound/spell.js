/* METAR GO, theme "Spellbound" (5.71.0): everything that moves or is drawn by code. Loaded together with look.css, only for users who
   have the feature "spellbound" and picked the theme. Vanilla JS, no build step.
   The app says what happens with spellTell('metar' | 'taf' | 'tab' | ...) (app.js, theme engine); hear() below answers. Without the theme nothing here runs.
   It only reads the app's own data (lastMetarObj, stationData, currentWind ...) and never changes a figure: a drawing may fail, the numbers stay.

   1 Helpers   2 Reading the reports   3 The hall behind the app   4 Title and seal   5 The film and the arrival   6 Things that fly
   7 The compass   8 The hour candle   9 The map   10 What the app tells   11 The options in Settings   12 Putting the theme on and taking it off   13 At a start */
(() => {
  'use strict';
  const S = window.SPELL = {}, IMG = '/spellbound/img/', V = '?v=' + window.APP_VERSION;

  /* ================================================================ 1  HELPERS */
  const $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)], id = n => document.getElementById(n), clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, wait = ms => new Promise(r => setTimeout(r, ms));
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } };
  const media = q => !!(window.matchMedia && window.matchMedia(q).matches), reduced = () => media('(prefers-reduced-motion: reduce)');
  const still = () => reduced() || get('efb_spell_hall') === 'still' || +get('efb_spell_slow') >= 2;      // the hall is a picture: Reduce Motion, chosen in the options, or too slow twice on this device (same rule in index.html and hall.js)
  const quiet = () => reduced() || get('efb_spell_small') === 'off';      // no small spells: quill, wand, owl, sparks, sheets that settle, the swinging needle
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
    return { wind: [typeof dir === 'number' ? dir : 0, Math.round(kt(m.wind_speed && m.wind_speed.value, u.wind_speed))], sm: miles(m.visibility && m.visibility.value, u.visibility), base: low.length ? Math.min(...low) : null, cover: top === 'VV' ? 'OVC' : top || 'CLR', blind: !cl.length && !!m.raw && !/\b(CLR|SKC|CAVOK|NSC|NCD)\b/.test(m.raw.split(/\s(?:RMK|TEMPO|BECMG|NOSIG)\b/)[0]), wx: (m.wx_codes || []).map(w => (w && w.repr) || '').join(' ') };
  }
  /* blind: the report has no cloud group at all (sensor out). The ceiling of the hall stays clear then, but nothing may call it a clear sky */
  /* the picture that stands in for the living hall: storm, snow, fog, rain; by a clear or half clear sky the time of day */
  const skyName = r => /TS/.test(r.wx) ? 'storm' : /SN/.test(r.wx) ? 'snow' : r.sm < 3 && /FG|BR|HZ/.test(r.wx) ? 'fog' : /RA|DZ|SH/.test(r.wx) ? 'rain' : r.phase !== 'night' ? r.phase : r.cover === 'CLR' ? 'clear' : 'few';
  const station = () => { try { return stationData || null; } catch (e) { return null; } }, metar = () => { try { return lastMetarObj && lastMetarObj.raw ? lastMetarObj : null; } catch (e) { return null; } };
  const say = r => r.wx ? wxWords(r.wx.split(' ')[0]) : r.blind ? '' : { CLR: 'clear sky', FEW: 'a few clouds', SCT: 'scattered clouds', BKN: 'broken clouds', OVC: 'overcast' }[r.cover];
  const cap = t => t ? t[0].toUpperCase() + t.slice(1) : t;

  /* what this phone saved at the last start: {icao, st: station, m: METAR}, read before the app replaces it */
  const saved = icao => { const one = t => { try { return JSON.parse(get(`cache_/api/weather?type=${t}&station=${icao}`)).data || null; } catch (e) { return null; } }; return icao ? { icao, st: one('station'), m: one('metar') } : null; };
  const ageOf = m => { const t = m && m.time ? Date.parse(m.time.dt) : NaN; return isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 60000)) : null; }, old = n => n == null ? '' : n < 60 ? `${n} min old` : `${Math.floor(n / 60)} h ${n % 60} min old`;

  /* ================================================================ 3  THE HALL BEHIND THE APP */
  let stage, show = null, sky = null;
  function build() {
    if (stage) return stage; stage = make('div', 'no-hall', '<img class="poster" alt="" draggable="false" decoding="sync"><canvas class="hall"></canvas><div class="veil"></div>'); stage.id = 'spellStage'; stage.setAttribute('aria-hidden', 'true'); document.body.prepend(stage);
    const p = $('.poster', stage); p.onload = () => p.classList.add('on');      // decoding=sync: WebKit decodes large pictures on the side and paints them in later. In 1 of about 110 starts (WebKitGTK) the hall stayed dark below the shade of .veil::after
    addEventListener('resize', () => { if (on) poster(); }); return stage;
  }
  function poster() { const n = `${IMG}still-${pic()}${sky ? skyName(sky) : 'clear'}.webp`, p = $('.poster', stage); if (stage.classList.contains('live') || p.dataset.n === n) return; p.dataset.n = n; p.src = n; }
  /* the sky of a reading on the ceiling, over s seconds */
  function shine(r, s) { sky = r; build(); stage.classList.toggle('bright', r.phase === 'day'); if (show && window.Spell) show.setLook(window.Spell.lookFor(r), s); poster(); }
  const now = () => { const m = metar(); return m ? { ...reading(m), phase: phaseAt(Date.now(), station()) } : null; };
  const off = () => !on && !(L && L.on);      // nobody wears the theme, and no film of it is on its way
  /* hall.js is there (its last line calls this): build the living hall. At a start with a film it plays; else it stands behind the app straight away. */
  S.hall = () => {
    if (show || !window.Spell || still() || off()) return; build(); const c = $('.hall', stage), H = window.Spell; show = new H.Show(stage, c); if (sky) show.look = show.from = show.to = H.lookFor(sky);
    show.on = { time: t => say4(t), leave: () => arrive(), state: m => { if (m === 'app') { if (show.live) stage.classList.add('live'); over(); } }, fail: why => { stage.classList.remove('live'); stage.classList.add('no-hall'); poster(); failed(why); }, back: () => { stage.classList.add('live'); stage.classList.remove('no-hall'); } };
    show.ready.then(ok => { if (!ok) return; if (still() || off()) { show.pause(true); return; } stage.classList.remove('no-hall'); if (!(L && L.on && !L.shown)) { show.rest(); return; } L.shown = true; film(L.len !== 'full', L.ready, () => L.end()); });
  };
  function onward() { show.pause(false); if (show.live) { stage.classList.remove('no-hall'); if (show.mode === 'wait') show.rest(); else stage.classList.add('live'); } }      // 'wait': it was stopped before its first picture
  /* the theme was picked in Settings: hall.js and its data come now */
  function fetchHall() { if (show || still() || window.Spell || fetchHall.asked) { if (!show) S.hall(); else if (!still()) onward(); return; } fetchHall.asked = true; for (const n of ['hall-data.js', 'hall.js']) { const e = make('script'); e.async = false; e.src = '/spellbound/' + n + V; e.onerror = () => { fetchHall.asked = false; e.remove(); }; document.head.append(e); } }

  /* living or a picture, after a change in the options or of Reduce Motion */
  function hallNow() {
    if (!on || !stage) return; if (still()) { if (show) show.pause(true); stage.classList.remove('live'); stage.classList.add('no-hall'); poster(); return; }
    if (show && (show.why || show.lost > 3)) { const c = show.canvas, n = c.cloneNode(false); n.removeAttribute('style'); c.replaceWith(n); show = null; }      // it had given up: a new try
    if (show && show.live) { onward(); if (sky) shine(sky, 0); } else fetchHall();
  }
  try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { hallNow(); options(); }); } catch (e) { }

  /* ================================================================ 4  TITLE AND SEAL over the sheet: airport, report time, flight category */
  const ON_TABS = ['metar', 'taf', 'weather'], tabName = () => { const e = $('.view-section.active'); return e ? e.id.slice(4) : ''; };
  let place, aheadOf = null;      // aheadOf: the forecast hour the candle shows instead of the report
  const nice = n => { n = String(n || '').trim().replace(/\s*\/\s*/g, ' ').replace(/\s+/g, ' '); if (n === n.toUpperCase()) n = n.toLowerCase().replace(/(^|[\s\-'.(])([a-z])/g, (m, a, b) => a + b.toUpperCase()); n = n.replace(/\bInternational\b|\bIntl\b/i, 'Intl').replace(/\s+(Airport|Arpt|Aerodrome)$/i, ''); return n.replace(/-/g, '\u2060-\u2060'); };
  function title() {
    const box = id('content-scroll'); if (!box) return; if (!place) { place = make('div', '', '<div><h2></h2><p></p></div><button type="button" class="sp-seal"></button>'); place.id = 'spellPlace'; $('button', place).addEventListener('click', () => { if (typeof openCompare === 'function') openCompare(); }); }
    if (place.parentElement !== box) box.prepend(place); const t = tabName(), away = place.hidden || !place.offsetWidth; place.hidden = !ON_TABS.includes(t); if (place.hidden) return; if (away && title.seen && !quiet()) { place.classList.add('come'); setTimeout(() => place.classList.remove('come'), 700); } title.seen = true;
    const m = metar(), st = station(), icao = (id('icao') && id('icao').value || '').trim().toUpperCase(), h = $('h2', place), p = $('p', place), cat = aheadOf ? aheadOf.cat : m && CAT.test(m.flight_rules) ? m.flight_rules : '';
    const name = st && st.icao && icao && st.icao !== icao ? icao : nice(st && st.name) || icao; if (h.textContent !== name) h.textContent = name; h.classList.toggle('long', name.length > 26);
    const age = ageOf(m); p.textContent = aheadOf ? aheadOf.text : !m ? '' : age == null ? 'Report' : `Report ${fmtHM(Date.parse(m.time.dt))}, ${old(age)}`; p.classList.toggle('old', !aheadOf && age > 60); setSeal($('.sp-seal', place), cat);
  }
  /* the room the name needs above the sheet of a screen (app.js asks while the next page comes in under the finger) */
  S.lead = tab => {
    if (!on || !place || !ON_TABS.includes(tab)) return 0; const was = place.hidden, v = $('.view-section.active'), s = place.style;
    if (was) { s.position = 'absolute'; s.visibility = 'hidden'; s.width = `${v ? v.offsetWidth : 333}px`; place.hidden = false; }      // measured out of the flow: else a page that is scrolled down would jump
    const h = place.offsetHeight + (parseFloat(getComputedStyle(place).marginBottom) || 0); if (was) { place.hidden = true; s.position = s.visibility = s.width = ''; } return h;
  };
  function setSeal(b, cat) { if ((b.dataset.c || '') === cat) return false; b.dataset.c = cat; b.innerHTML = cat ? seal(cat, true) : ''; b.setAttribute('aria-label', cat ? `${cat}. Compare sources` : 'Compare sources'); return true; }

  /* ================================================================ 5  THE FILM AND THE ARRIVAL
     A spark is struck, flies down the hall, lights the candles bay by bay and wakes the brass globe; the lettering is drawn in light, then
     the hall opens onto the app: the header drops, the ribbons unroll, the sheet settles, the seal is stamped. */
  const L = window.__startFilm && window.__startFilm.id === 'spellbound' ? window.__startFilm : null, root = document.documentElement; let said = null, done = null, first = null;      // first: the saved report the film starts with
  function film(short, open, end) {
    if (!said) { said = make('div', '', `<p class="tells" aria-hidden="true"></p><p class="ver">Version ${window.APP_VERSION}</p><button type="button" class="skip">Skip</button>`); said.id = 'spellWords'; said.addEventListener('click', () => show && show.skip()); addEventListener('keydown', e => { if (show && e.key === 'Escape' && root.classList.contains('spell-film')) { e.stopPropagation(); show.skip(); } }, true); }
    document.body.append(said); said.classList.remove('say'); done = end; const b = id('launchScreen'); if (b) b.classList.add('lit'); root.classList.remove('spell-intro'); root.classList.add('spell-film'); stage.classList.add('live'); show.open = false; if (open) show.release(); show.play(short);
  }
  /* near the end: whose sky this is. The app's own word lists are there by now; without them the film stays silent. */
  function say4(t) { if (!said || t < window.Spell.FILM.dur - 1.75 || said.classList.contains('say')) return; tells(); said.classList.add('say'); }
  function tells() {
    const e = said && $('.tells', said), m = metar() || (first && first.m), st = metar() ? station() : first && first.st, r = metar() ? now() : first && first.r; if (!e) return; e.textContent = ''; if (!m || !r || typeof wxWords !== 'function') return;
    e.append(nice(st && st.name) || m.station || first && first.icao || ''); e.append(make('br')); e.append(cap([say(r), !m.wind_speed || m.wind_speed.value == null ? '' : r.wind[1] ? `wind ${r.wind[1]} knots` : 'no wind'].filter(Boolean).join(', '))); const a = ageOf(m); if (a > 60) { e.append(make('br')); e.append(`Report ${old(a)}`); }
  }
  function arrive() { if (!root.classList.contains('spell-film')) return; root.classList.remove('spell-film'); if (said) said.classList.remove('say'); root.classList.add('spell-intro'); clearTimeout(arrive.t); arrive.t = setTimeout(() => root.classList.remove('spell-intro'), 1700); if (on) enter(260, true); }
  function over() { if (said) said.remove(); const f = done; done = null; if (f) f(); }
  /* the hall gave up. At a start: is the app not ready yet, the candle stands there again until it is; index.html then opens the app the usual way */
  function failed(why) {
    const start = L && L.on, b = id('launchScreen'); if (start) done = null; if (start && !L.ready) { root.classList.remove('spell-film'); if (b) b.classList.remove('lit'); } else if (root.classList.contains('spell-film')) arrive(); over(); if (start) L.fail(why);
  }

  /* ================================================================ 6  THINGS THAT FLY: sparks, quill, wand, owl, letters
     All on one layer over the app (#spellFly) that lets every touch through. calm(): nothing flies with Reduce Motion, small spells off or a hidden page. */
  const calm = () => !on || quiet() || document.hidden; let fly = null, sparks = null;
  function air() {
    if (!fly) { fly = make('div', '', '<canvas hidden></canvas><i class="sp-quill"></i><i class="sp-wand"></i><i class="sp-owl"></i>'); fly.id = 'spellFly'; fly.setAttribute('aria-hidden', 'true'); sparks = new Sparks($('canvas', fly)); }
    if (!fly.isConnected) document.body.append(fly); return fly;
  }
  const at = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height, r.left, r.top]; };
  const inView = (e, top = 70) => { if (!e || !e.offsetWidth) return false; const r = e.getBoundingClientRect(); return r.bottom > top + 20 && r.top < innerHeight - 24; };
  class Sparks {
    constructor(c) { this.c = c; this.x = c.getContext('2d'); this.p = []; this.f = []; const e = this.dot = make('canvas'); e.width = e.height = 48; const x = e.getContext('2d'), g = x.createRadialGradient(24, 24, 0, 24, 24, 24); for (const [o, k] of [[0, 'rgba(255,250,228,1)'], [.16, 'rgba(255,226,140,1)'], [.34, 'rgba(250,164,48,.62)'], [.62, 'rgba(214,92,16,.18)'], [1, 'rgba(200,70,10,0)']]) g.addColorStop(o, k); x.fillStyle = g; x.fillRect(0, 0, 48, 48); }
    /* n sparks from (x, y); o: v speed, up lift, life, r size, g gravity, spread start radius */
    burst(x, y, n, o = {}) { const { v = 90, up = 0, life = .8, r = 5, g = 160, spread = 2 } = o; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, q = v * (.25 + .9 * Math.random()), s = Math.random() * spread, b = Math.random() * 6.28; this.p.push({ x: x + Math.cos(b) * s, y: y + Math.sin(b) * s, vx: Math.cos(a) * q, vy: Math.sin(a) * q - up, t: 0, L: life * (.55 + .8 * Math.random()), r: r * (.45 + .8 * Math.random()), g, tw: Math.random() * 6.28 }); } if (this.p.length > 700) this.p.splice(0, this.p.length - 700); this.go(); }
    /* one light that travels from a to b in an arc and leaves a tail */
    fly(ax, ay, bx, by, ms, done, bow = 40) { this.f.push({ ax, ay, bx, by, cx: (ax + bx) / 2 + bow, cy: (ay + by) / 2 - 30, ms, t: 0, done }); this.go(); }
    go() { if (this.raf) return; const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(innerWidth * d), h = Math.round(innerHeight * d); this.d = d; if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; } this.c.hidden = false; this.last = 0; this.raf = requestAnimationFrame(t => this.tick(t)); }
    tick(now) {
      const dt = this.last ? Math.min(.05, (now - this.last) / 1000) : .016, x = this.x, d = this.d; this.last = now; x.clearRect(0, 0, this.c.width, this.c.height);
      this.f = this.f.filter(q => { q.t += dt * 1000; const k = Math.min(1, q.t / q.ms), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, u = 1 - e, X = u * u * q.ax + 2 * u * e * q.cx + e * e * q.bx, Y = u * u * q.ay + 2 * u * e * q.cy + e * e * q.by, R = 11 * d; this.raf = 1; this.burst(X, Y, 2, { v: 16, life: .5, r: 3.4, g: 60 }); x.globalAlpha = 1; x.drawImage(this.dot, X * d - R, Y * d - R, R * 2, R * 2); if (k >= 1) { if (q.done) q.done(); return false; } return true; });
      const f = Math.exp(-1.6 * dt); this.p = this.p.filter(p => { p.t += dt; if (p.t >= p.L) return false; const k = p.t / p.L; p.vx *= f; p.vy = p.vy * f + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; const R = p.r * (1 - .45 * k) * d * 1.7; x.globalAlpha = Math.max(0, (1 - k) * (.62 + .38 * Math.sin(p.t * 34 + p.tw))); x.drawImage(this.dot, p.x * d - R, p.y * d - R, R * 2, R * 2); return true; }); x.globalAlpha = 1;
      if (this.p.length || this.f.length) this.raf = requestAnimationFrame(t => this.tick(t)); else { this.raf = 0; this.c.hidden = true; }
    }
  }
  /* a movement over ms: f(0..1) with every picture; resolves at the end. stop() may end it early */
  const during = (ms, f, stop) => new Promise(ok => { let t0 = 0; const g = t => { if (!t0) t0 = t; const k = clamp((t - t0) / ms); if (stop && stop()) return ok(false); f(k, t); if (k < 1) requestAnimationFrame(g); else ok(true); }; requestAnimationFrame(g); });

  /* a screen comes up: its sheet settles, the signs are drawn, and the seal is pressed anew. delay in ms */
  function enter(delay = 0, big) {
    const v = $('.view-section.active'), b = place && !place.hidden && $('.sp-seal', place); if (quiet() || !v) return; v.classList.remove('sp-enter', 'sp-draw'); void v.offsetWidth; v.classList.add('sp-enter', 'sp-draw'); clearTimeout(enter.t); enter.t = setTimeout(() => v.classList.remove('sp-enter', 'sp-draw'), 1900);
    if (b && big) { b.classList.remove('stamp'); b.classList.add('await'); setTimeout(() => stamp(b, true), delay + 360); }
    swing(); soon(delay + 520);
  }
  /* the seal falls, and sparks fly from under it */
  function stamp(b, big) { if (!b || !b.firstElementChild) return; b.classList.remove('stamp', 'await'); void b.offsetWidth; b.classList.add('stamp'); shower(b, big); }
  /* the small seals of the dashboard. Never touch their style attribute: look.css knows the badge of a card by its text, and the browser writes that text anew at every change */
  function press(e, wait = 0) { if (!e) return; e.classList.remove('sp-press'); void e.offsetWidth; e.classList.add('sp-press'); if (wait && e.getAnimations) for (const a of e.getAnimations()) if (a.animationName === 'sp-stamp') a.effect.updateTiming({ delay: wait }); setTimeout(() => e.classList.remove('sp-press'), wait + 900); shower(e, false, wait); }
  function shower(e, big, wait = 0) { if (!calm()) setTimeout(() => { if (calm() || !inView(e, 0)) return; air(); const [x, y, w] = at(e); sparks.burst(x, y, big ? 34 : 14, { v: big ? 150 : 90, spread: w * .42, life: .7, r: big ? 5 : 3.6, g: 220 }); }, wait + 300); }

  /* ── the quill writes a new report. The text itself is never touched: it is uncovered letter by letter, and one tap uncovers the rest ── */
  const written = new Set(); let pen = null;
  const rawBox = () => ['rawMetar2', 'rawMetar'].map(id).find(e => e && e.offsetWidth);
  /* the places of all letters, line by line: {y, h, c: [[left, width, text node, index], ...]} */
  function letters(el) {
    const box = el.getBoundingClientRect(), L = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), g = document.createRange(); let n;
    while ((n = walk.nextNode())) for (let i = 0; i < n.length; i++) { g.setStart(n, i); g.setEnd(n, i + 1); const r = g.getClientRects()[0]; if (!r || !r.width) continue; const y = r.top - box.top; if (!L.length || Math.abs(y - L[L.length - 1].y) > r.height * .6) L.push({ y, h: r.height, c: [] }); L[L.length - 1].c.push([r.left - box.left, r.width, n, i]); } return L;
  }
  const unwritten = () => { const el = rawBox(), m = metar(); return !pen && !calm() && el && m && !written.has(m.raw) && inView(el, 120) && el.textContent.trim() === String(m.raw).trim() ? el : null; };
  const bare = el => { if (el) el.style.clipPath = ''; };
  /* in ms the quill comes; until then the paper stays empty (and never longer than a moment, whatever happens) */
  function soon(ms) { clearTimeout(soon.t); clearTimeout(soon.x); bare(soon.el); soon.el = null; const el = unwritten(); if (!el) return; soon.el = el; el.style.clipPath = 'inset(0 0 100% 0)'; soon.t = setTimeout(() => { if (!write()) bare(el); }, ms); soon.x = setTimeout(() => { if (!pen) bare(el); }, ms + 900); }
  function write() {
    const el = unwritten(); if (!el) return false; const L = letters(el), m = metar(); written.add(m.raw);
    const all = L.reduce((a, l, i) => (l.c.forEach(c => a.push([i, ...c])), a), []), N = all.length; if (N < 8) return false; const Q = $('.sp-quill', air()), wet = window.Highlight && window.CSS && CSS.highlights ? document.createRange() : null; if (wet) CSS.highlights.set('spell-wet', new Highlight(wet));
    const edge = l => (L[l].y + L[l].h + L[l + 1].y) / 2, me = pen = { off: false }, stop = () => { me.off = true; }, dry = (a, b) => { if (wet) { try { wet.setStart(all[a][3], all[a][4]); wet.setEnd(all[b][3], all[b][4] + 1); } catch (e) { } } }; addEventListener('pointerdown', stop, { once: true, capture: true }); addEventListener('resize', stop, { once: true });
    during(Math.min(1700, 500 + N * 13), (k, t) => {
      const f = k * N, i = Math.min(N - 1, f | 0), [l, x0, w] = all[i], x = x0 + w * Math.min(1, f - i), y0 = l ? edge(l - 1) : -8, y1 = l === L.length - 1 ? 9999 : edge(l), b = el.getBoundingClientRect(); el.style.clipPath = `polygon(-9px -8px, 110% -8px, 110% ${y0}px, ${x}px ${y0}px, ${x}px ${y1}px, -9px ${y1}px)`; dry(Math.max(0, i - 20), i);
      Q.style.transform = `translate(${(b.left + x - 3.8).toFixed(1)}px,${(b.top + L[l].y + L[l].h * .74 + Math.sin(t * .055) * 2.6 - 49).toFixed(1)}px) rotate(${(-39 + Math.sin(t * .021) * 3).toFixed(1)}deg)`; Q.classList.add('on');
    }, () => me.off || !on || rawBox() !== el || !all[0][3].isConnected).then(async full => {
      el.style.clipPath = ''; Q.classList.remove('on'); removeEventListener('pointerdown', stop, true); removeEventListener('resize', stop); pen = null; if (full) { const a = Q.style.transform; Q.animate([{ transform: a, opacity: 1 }, { transform: a.replace(/translate\(([\d.-]+)px,([\d.-]+)px\) rotate\([\d.-]+deg\)/, (q, x, y) => `translate(${+x + 46}px,${+y - 104}px) rotate(-64deg)`), opacity: 0 }], { duration: 480, easing: 'cubic-bezier(.4,0,.7,.4)' }); if (wet) await during(900, k => dry(Math.min(N - 1, Math.max(0, N - 20) + (k * 20 | 0)), N - 1)); }
      if (wet) CSS.highlights.delete('spell-wet');
    });
    return true;
  }

  /* ── ↻: the wand calls for the newest reports ── */
  function cast() {
    if (calm() || cast.busy) return; cast.busy = true; const V = $('.sp-wand', air()), w = Math.min(innerWidth, 480), h = Math.min(innerHeight, 844), ox = (innerWidth - w) / 2, tip = 222; V.style.opacity = 1;
    during(820, k => { const e = k * k * (3 - 2 * k), x = ox + w * (.50 + .13 * e), y = h * (.80 - .06 * Math.sin(e * Math.PI)), r = (-152 + 92 * e) * Math.PI / 180; V.style.transform = `translate(${x.toFixed(1)}px,${(y - 9.5).toFixed(1)}px) rotate(${r.toFixed(3)}rad)`; sparks.burst(x + Math.cos(r) * tip, y + Math.sin(r) * tip, 7, { v: 46, life: 1.05, r: 4.4, g: 120, spread: 4 }); }).then(() => { V.animate([{ opacity: 1 }, { opacity: 0 }], 260); V.style.opacity = 0; cast.busy = false; });
  }

  /* ── the owl: comes in, drops or takes a letter at `to`, and leaves. act() at that moment ── */
  function owl(to, act, o = {}) {
    const O = $('.sp-owl', air()), A = o.from || [innerWidth + 60, 40], B = [to[0] - 85, to[1] - 124], C = o.away || [-230, 30], me = owl.run = (owl.run || 0) + 1, D = 1250, E = 1150; let hit = false; O.style.opacity = 1;
    return during(D + E, (k, now) => {
      const t = k * (D + E); let x, y, s, r; if (t < D) { const q = t / D, e = 1 - Math.pow(1 - q, 2.2); x = A[0] + (B[0] - A[0]) * e; y = A[1] + (B[1] - A[1]) * e * e - Math.sin(q * Math.PI) * 46; s = .55 + .45 * e; r = -9 * Math.sin(q * Math.PI); }
      else { if (!hit) { hit = true; act(); } const q = Math.min(1, (t - D) / E), e = q * q * (1.6 - .6 * q); x = B[0] + (C[0] - B[0]) * e; y = B[1] + (C[1] - B[1]) * (1 - Math.pow(1 - q, 1.7)) + Math.sin(q * 9) * 5; s = 1 - .3 * e; r = -13 * Math.min(1, q * 3); }
      O.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${s.toFixed(3)}) rotate(${r.toFixed(1)}deg)`; O.style.backgroundPosition = `${-170 * (Math.floor(t / 1000 * 21) % 10)}px ${hit === !o.fetch ? -145 : 0}px`;
    }, () => owl.run !== me).then(full => { if (!hit) act(); if (full) O.style.opacity = 0; });
  }
  function letter(cat) { const e = make('div', 'sp-letter', `<svg viewBox="0 0 64 38"><path d="M2 2L32 21 62 2M2 36L25 17M62 36L39 17"/></svg>${cat ? seal(cat) : ''}`); air().append(e); return e; }
  /* the dashboard was refreshed: a letter for the first airport whose report is new, and a fresh seal on all of them */
  const rawOf = k => { try { return multiDataCache[k].metar.raw || ''; } catch (e) { return ''; } }; let was = null;
  function post(step) {
    if (step === 'ask') { was = Object.fromEntries(multiAirports.map(k => [k, rawOf(k)])); cast(); return; }
    const w = was, box = id('multiGrid'); was = null; if (!w || calm() || !box || !box.offsetWidth) return; const badge = r => $('.dl-cat', r) || $('.multi-header [style*="font-weight:900"]', r), rows = multiAirports.filter(k => w[k] && rawOf(k) && rawOf(k) !== w[k]).map(k => $(`[data-icao="${k}"]`, box)).filter(r => r && badge(r)); if (!rows.length) return;
    const first = rows.find(r => inView(r, 150)); const all = () => { let n = 0; for (const r of rows) { const d = r === first ? 0 : inView(r, 0) ? ++n * 75 : 0; press(badge(r), d); r.classList.add('sp-fresh'); setTimeout(() => r.classList.remove('sp-fresh'), 1500); } }; if (!first) { all(); return; }
    const k = first.dataset.icao, [x, y] = at(badge(first)); owl([x + 6, y - 20], () => {
      if (calm()) { all(); return; } const L = letter(CAT.test(multiDataCache[k].metar.flight_rules) ? multiDataCache[k].metar.flight_rules : ''), sx = x + 4, sy = Math.max(20, y - 24); L.animate([{ transform: `translate(${sx - 37}px,${sy - 23}px) rotate(-6deg)`, opacity: 1 }, { transform: `translate(${sx - 26}px,${sy + 6}px) rotate(13deg)`, opacity: 1, offset: .38 }, { transform: `translate(${sx - 44}px,${y - 28}px) rotate(-9deg)`, opacity: 1, offset: .72 }, { transform: `translate(${x - 37}px,${y - 23}px) rotate(0) scale(1.06)`, opacity: 1, offset: .9 }, { transform: `translate(${x + 60}px,${y - 23}px) scale(3.6,1.5)`, opacity: 0 }], { duration: 820, easing: 'ease-in-out' }).onfinish = () => L.remove(); setTimeout(all, 640);
    });
  }
  /* a briefing was sent: a page folds into a letter, is sealed, and the owl takes it */
  async function send() {
    const m = metar(); if (calm() || !m || send.busy) return; send.busy = true; const w = Math.min(330, innerWidth - 40), h = 210, x = innerWidth / 2, y = innerHeight * .46, g = make('div', 'sp-page'), st = station(), cat = CAT.test(m.flight_rules) ? m.flight_rules : ''; g.append(make('b')); g.firstChild.textContent = nice(st && st.name) || m.station || ''; const p = make('p'); p.textContent = m.raw; g.append(p); Object.assign(g.style, { width: `${w}px`, height: `${h}px` }); air().append(g); const L = letter(cat); L.style.opacity = 0; L.style.transform = `translate(${x - 37}px,${y - 23}px)`;
    const to = (a, b, r = 0) => `translate(${x - w / 2}px,${y - h / 2}px) rotate(${r}deg) scale(${a},${b})`; g.animate([{ transform: to(.9, .9), opacity: 0 }, { transform: to(1, 1), opacity: 1, offset: .22 }, { transform: to(1, 1), opacity: 1, offset: .42 }, { transform: to(.62, .42, -2), opacity: 1, offset: .74 }, { transform: to(74 / w, 46 / h), opacity: .2 }], { duration: 1250, easing: 'ease-in-out' }).onfinish = () => g.remove();
    await wait(1130); L.style.opacity = 1; const im = $('img', L); if (im) { im.classList.add('sp-press'); shower(im); } await wait(560); await owl([x, y - 20], () => { L.remove(); if (!calm()) sparks.burst(x, y, 16, { v: 80, life: .6, r: 3.6 }); }, { from: [-200, 60], away: [innerWidth + 70, -120], fetch: true }); L.remove(); send.busy = false;
  }

  /* ── Decoded view: every code group sends a spark to its card, and the cards come up one by one (the cards appear by CSS alone, whatever happens here) ── */
  const GROUP = [[/^WIND/, /\b(?:\d{3}|VRB|\/{3})\d{2,3}(?:G\d{2,3})?(?:KT|MPS)\b(?: \d{3}V\d{3})?/], [/^VISIB/, /\bCAVOK\b|(?:\b\d )?\bM?P?\d+(?:\/\d+)?SM\b|\s\d{4}(?=\s)/], [/^CEIL/, /\b(?:BKN|OVC|VV|SCT|FEW)\d{3}\w*|\b(?:CLR|SKC|NSC|NCD|CAVOK)\b/], [/^ALTI|^QNH/, /\b[AQ]\d{4}\b/], [/^PRESENT/, /\s(?:[+-]|VC)?(?:MI|PR|BC|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|PL|GR|GS|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS|UP)+(?=\s)/], [/^TEMP/, /\bM?\d{2}\/M?\d{2}\b/]];
  function decoded(open) {
    const el = rawBox(), box = el && el.closest('#weather-metar-pane, #tab-metar'), grid = box && $('.metar-grid', box); if (!open || !grid || calm()) return; const cards = [...grid.children].filter(e => e.offsetWidth); grid.classList.remove('sp-deal'); void grid.offsetWidth; cards.forEach((c, i) => c.style.setProperty('--k', i)); grid.classList.add('sp-deal'); setTimeout(() => grid.classList.remove('sp-deal'), 500 + cards.length * 110 + 900);
    const txt = el.textContent, L = letters(el).flatMap(l => l.c.map(c => ({ x: c[0], y: l.y + l.h / 2, w: c[1], n: c[2], i: c[3] }))), b = el.getBoundingClientRect(); let n = 0; const offs = new Map(), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t, o = 0; while ((t = walk.nextNode())) { offs.set(t, o); o += t.length; }
    cards.forEach((c, i) => { const lab = ($('.m-label', c) || {}).textContent || '', g = GROUP.find(g => g[0].test(lab.trim().toUpperCase())), q = g && g[1].exec(txt.split(' RMK')[0] + ' '); if (!q) return; const p = L.find(c => offs.get(c.n) + c.i === q.index + (q[0].length >> 1)); if (!p) return; air(); const bow = n++ % 2 ? 60 : -50; setTimeout(() => { if (calm() || !inView(c, 0)) return; const [x, y, , , lx] = at(c); sparks.fly(b.left + p.x, Math.max(-20, el.getBoundingClientRect().top + p.y), Math.min(lx + 40, x), y, 420, () => sparks.burst(Math.min(lx + 40, x), y, 8, { v: 60, life: .5, r: 3 }), bow); }, 60 + i * 110); });
  }

  /* ================================================================ 7  THE COMPASS
     WindRose2 in app.js decides what is shown and where; this is the face it draws on: a brass ring around night-blue enamel, a gem where
     the wind comes from, a feather for a needle. The needle swings like a real one; everything else stands in its place at once. */
  const NIGHT = { bg: '#0B1030', card: '#2A3673', text: '#FBEBC6', sub: '#D9C79B', border: '#C8924A', accent: '#F7D98E', danger: '#FF7E6B', warn: '#FFC557', success: '#83E3A4', north: '#F7D98E', font: '"Alegreya Sans",system-ui,sans-serif' };
  const pics = {}, dials = new Map(), roses = new WeakMap();
  const picture = n => pics[n] || (pics[n] = Object.assign(new Image(), { onload() { this.ok = true; if (on && pics.bezel && pics.bezel.ok && pics.pointer && pics.pointer.ok) redrawWindRoses(); }, src: IMG + n + '.webp' }));
  /* enamel, stars and ring, drawn once per size */
  function dial(px) {
    let e = dials.get(px); if (e) return e; e = make('canvas'); e.width = e.height = px * 2 + 2; const x = e.getContext('2d'), m = px + 1, r = px, g = x.createRadialGradient(m, m - r * .16, 0, m, m, r * .76), dot = (a, q, s) => { x.beginPath(); x.arc(m + Math.cos(a) * q, m + Math.sin(a) * q, s, 0, 7); x.fill(); };
    g.addColorStop(0, '#36459A'); g.addColorStop(.55, '#1D2768'); g.addColorStop(1, '#0B1036'); x.fillStyle = g; x.beginPath(); x.arc(m, m, r * .75, 0, 7); x.fill();
    x.fillStyle = '#F6DFA6'; for (let i = 0; i < 46; i++) { x.globalAlpha = .28 + .55 * (i * .618 % 1); dot(i * 2.399, Math.sqrt((i + .6) / 46) * .69 * r, Math.max(.5, r * (.0035 + .0065 * (i * .382 % 1)))); }
    x.globalAlpha = .38; x.strokeStyle = '#E3B463'; x.lineWidth = Math.max(1, r * .008); x.beginPath(); x.arc(m, m, r * .62, 0, 7); x.stroke(); x.globalAlpha = 1;
    const s = r / 349.5 * 720; x.drawImage(pics.bezel, m - s / 2, m - s / 2, s, s); if (dials.size > 5) dials.clear(); dials.set(px, e); return e;
  }
  const FACE = {
    pal: NIGHT, ring: .735, rwyW: 18,
    face(x, cx, cy, R, d) { const px = Math.round(R * d); x.drawImage(dial(px), cx - R - 1 / d, cy - R - 1 / d, (px * 2 + 2) / d, (px * 2 + 2) / d); },
    /* the ruby: the wind comes from here. With a colour: the empty setting of another wind (TEMPO, PROB) */
    gem(x, cx, cy, R, b, col) {
      const a = b * Math.PI / 180, X = cx + Math.sin(a) * R * .925, Y = cy - Math.cos(a) * R * .925, r = Math.max(4.8, R * .062), c = (q, f) => { x.beginPath(); x.arc(X, Y, q, 0, 7); x.fillStyle = f; x.fill(); }; if (col) { c(r, 'rgba(11,16,48,.88)'); x.lineWidth = r * .36; x.strokeStyle = col; x.stroke(); return; }
      let g = x.createRadialGradient(X, Y, r * .6, X, Y, r * 2.5); g.addColorStop(0, 'rgba(255,72,60,.6)'); g.addColorStop(1, 'rgba(255,72,60,0)'); c(r * 2.5, g); c(r * 1.28, '#5E3A12'); c(r * 1.12, '#F4CF82'); g = x.createRadialGradient(X - r * .3, Y - r * .42, r * .06, X, Y, r); g.addColorStop(0, '#FFE0DA'); g.addColorStop(.3, '#F0404A'); g.addColorStop(1, '#6E0714'); c(r * .94, g);
    },
    needle(x, cx, cy, b, L, k) {
      const h = L * 2, w = h * 90 / 420; x.save(); x.translate(cx, cy); x.rotate((b + 180) * Math.PI / 180); const d = x.getTransform ? Math.hypot(x.getTransform().a, x.getTransform().b) : 1; x.shadowColor = 'rgba(0,0,10,.6)'; x.shadowBlur = 4 * k * d; x.shadowOffsetY = 2.4 * k * d; x.drawImage(pics.pointer, -w / 2, -h / 2, w, h); x.restore();
      const r = 5.4 * k, g = x.createRadialGradient(cx - r * .3, cy - r * .4, r * .1, cx, cy, r); g.addColorStop(0, '#FFF3CB'); g.addColorStop(.45, '#D79A42'); g.addColorStop(1, '#69400F'); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fillStyle = g; x.fill();
    }
  };
  /* app.js asks for the face before it draws a rose. null: draw the usual one (theme off, pictures not there yet, very small) */
  S.compass = (c, size) => {
    if (!on || size < 110) return null; picture('bezel'); picture('pointer'); if (!pics.bezel.ok || !pics.pointer.ok) return null; const q = roses.get(c) || {}; roses.set(c, q);
    return { ...FACE, off: q.x || 0, seen(e, o) { q.o = o; const d = typeof o.dir === 'number' && !o.none && (o.spd > 0 || o.gust > 0) ? o.dir : null; if (q.self) return; if (d != null && d !== q.d) push(c, q, q.d == null ? -110 : ((q.d - d + 540) % 360 - 180) + (q.x || 0)); q.d = d; o.skin.off = q.x; } };
  };
  /* a spring with little damping takes the needle to its mark; from: degrees away from it */
  function push(c, q, from) {
    if (quiet() || !c.offsetWidth || Math.abs(from) < 1) { q.x = q.v = 0; return; } q.x = from; q.v = q.v || 0; if (q.raf) return; let last = 0;
    const f = t => {
      q.raf = 0; if (!on || !q.o || !c.offsetWidth) { q.x = q.v = 0; return; } const dt = last ? Math.min(.04, (t - last) / 1000) : .016; last = t;
      for (let i = 0; i < 4; i++) { q.v += (-34 * q.x - 3.1 * q.v) * dt / 4; q.x += q.v * dt / 4; } if (Math.abs(q.x) < .25 && Math.abs(q.v) < 1.5) q.x = q.v = 0;
      q.self = true; try { WindRose2.draw(c, { ...q.o, skin: { ...q.o.skin, off: q.x } }); } finally { q.self = false; if (c.id !== 'windRoseBig') c.style.width = c.style.height = ''; } if (q.x || q.v) q.raf = requestAnimationFrame(f);
    }; q.raf = requestAnimationFrame(f);
  }
  /* a screen with a compass comes up: the needle has to find its mark again */
  function swing() { for (const n of ['windRose', 'windRose2', 'windRoseBig']) { const c = id(n), q = c && roses.get(c); if (q && q.d != null && c.offsetWidth) push(c, q, -100); } }

  /* ================================================================ 8  THE HOUR CANDLE
     The TAF as a candle that burns down: every hour has the same length, the flame stands at now. Pull it down and the hall shows the sky to come.
     Figures, words, units and categories are the app's own (windFigure, wxWords, _tafOwn ...). A group that only says what changes (BECMG) shows
     the rest in lighter ink; TEMPO and PROB are lines of their own in the block in which they begin. The raw TAF stays below, untouched. */
  const MIN = 60000, HR = 3600000, TEMPS = /^(TEMPO|INTER|PROB)/i, CLOUDS = { FEW: 'Few clouds', SCT: 'Scattered', BKN: 'Broken', OVC: 'Overcast', VV: 'Sky hidden, VV' };
  let box = null, fc = null, pulled = null;      // fc: the forecast that is drawn; pulled: the time the flame was pulled to (ms), null: it stands at now
  const UTC = { mode: 'utc', suffix: 'Z' }, two = n => String(n).padStart(2, '0'), clock = (ms, eff) => { const p = tzParts(ms, eff); return two(p.h) + (p.mi ? two(p.mi) : '') + (eff.mode === 'utc' ? 'Z' : eff.mode === 'airport' ? 'L' : ''); };
  /* the second time zone under each hour: the airport's own time beside UTC, else UTC. null: nothing to add */
  const second = ms => { if (tzEffective().mode !== 'utc') return UTC; const a = { mode: 'airport', suffix: 'L', iana: stationTzName }; return meteoDataCache && tzOffsetMin(ms, a) ? a : null; };

  /* what a group itself says, in the app's words. null: nothing about it; '': that there is none (NSW, CAVOK) */
  function stated(x, U) {
    const f = x.f, r = ` ${x.raw.toUpperCase().split(' RMK ')[0]} `, has = c => new RegExp(`\\s(${c})\\s`).test(r), o = { wind: null, vis: null, wx: null, sky: null }, km = get('efb_vis_unit'), dir = f.wind_direction || {}, high = a => a == null ? 'height not given' : formatAltDisplay(a * 100);
    const all = !/^BECMG/i.test(f.type || '') || !x.raw, told = re => all || re.test(r);      // the Aviation Weather Center fills a BECMG group up with what held before: only what its text says is new
    if (told(/(KT|MPS|KMH)\s/) && f.wind_speed && f.wind_speed.value != null) o.wind = windFigure(dir.repr === 'VRB' ? 'VRB' : dir.value, windToKt(f.wind_speed.value, U.wind_speed), windToKt(f.wind_gust ? f.wind_gust.value : null, U.wind_speed));
    const more = /\sP(\d)SM\s/.exec(r), m = /\s(\d{4})(?:NDV)?\s/.exec(r), far = km === 'sm' ? '6+ SM' : '10 km+';
    if (has('CAVOK')) { o.vis = far; o.sky = 'CAVOK'; } else if (more) o.vis = km === 'km' ? '10 km+' : `${more[1]}+ SM`; else if (m && !/SM\s/.test(r)) o.vis = +m[1] >= 9999 ? far : km === 'sm' ? formatVisDisplay(+m[1] / 1609.34) : `${(+m[1]).toLocaleString('en-US')} m`; else if (told(/\dSM\s/) && f.visibility && f.visibility.value != null) o.vis = visFigure({ visibility: f.visibility, units: U });
    const wx = (f.wx_codes || []).map(w => w && w.repr).filter(c => c && c !== 'NSW' && (all || r.includes(` ${c} `))); if (wx.length) o.wx = wx.map(wxWords).join(', '); else if (has('NSW')) o.wx = 'no significant weather'; else if (has('CAVOK')) o.wx = '';
    const cl = told(/\s(FEW|SCT|BKN|OVC|VV)[\d/]{3}/) ? (f.clouds || []).filter(c => c && CLOUDS[c.type]) : [], rank = ['FEW', 'SCT'], c = cl.find(q => rank.indexOf(q.type) < 0) || cl.reduce((a, q) => !a || rank.indexOf(q.type) > rank.indexOf(a.type) ? q : a, null), cb = q => q && /^(CB|TCU)$/.test(q.modifier || '') ? ' ' + q.modifier : '', tower = cl.find(q => q !== c && cb(q));
    if (c) o.sky = `${CLOUDS[c.type]} ${high(c.altitude)}${cb(c)}${tower ? `,${cb(tower)} ${high(tower.altitude)}` : ''}`; else if (has('SKC|CLR')) o.sky = 'Clear sky'; else if (has('NSC|NCD')) o.sky = 'No significant cloud';
    const ws = /\sWS(\d{3})\/(\d{3})(\d{2,3})KT\s/.exec(r); if (ws) o.ws = `Wind shear ${high(+ws[1])}: ${windFigure(+ws[2], +ws[3], null)}`; return o;
  }
  /* a number stays with its unit, a span of hours in one piece */
  const tie = t => escHtml(t).replace(/([\d+\u00bc-\u00be\u215b-\u215e]) (?=(ft|SM|kt|m|km\+?|G\d+)\b)/g, '$1\u00a0').replace(/(\u00b0|VV|VRB) (?=\d)/g, '$1\u00a0').replace(/ft (?=CB|TCU)/g, 'ft\u00a0').replace(/\d{2,4}\u2013\d{2,4}[ZL]?/g, '<span class="nb">$&</span>');
  const windy = t => /^(\d|VRB)/.test(t || '') ? `wind ${t}` : (t || '').toLowerCase();      // in a sentence
  function forecast() {
    let F, U, raw; try { F = tafDataCache; U = tafUnitsCache || {}; raw = String((window._lastTafObj || {}).raw || ''); } catch (e) { return null; } if (!Array.isArray(F) || !F.length) return null;
    /* the text of each group: the raw TAF cut before every change word (the Aviation Weather Center's data has no text per group) */
    const cut = raw.replace(/\b(PROB\d\d) (TEMPO|INTER)\b/g, '$1_$2').split(/\s+(?=FM\d{6}\b|BECMG\b|TEMPO\b|INTER\b|PROB\d\d)/), ms = t => Date.parse(t && t.dt);
    const all = F.map((f, i) => ({ f: f || {}, raw: cut.length === F.length ? cut[i] : String(f && (f.raw || f.sanitized) || ''), a: ms(f && f.start_time), b: ms(f && f.end_time) })).filter(x => isFinite(x.a) && isFinite(x.b) && x.b > x.a).sort((p, q) => p.a - q.a), temps = all.filter(x => TEMPS.test(x.f.type || '')), main = all.filter(x => !temps.includes(x)); if (!main.length) return null;
    const from = all[0].a, to = Math.max(...all.map(x => x.b)), none = { wind: null, vis: null, ceil: null }; let was = null;
    main.forEach((x, i) => {      // FROM starts afresh, BECMG takes over what it does not mention; each holds until the next one starts
      const full = !was || !/^BECMG/i.test(x.f.type || ''), s = stated(x, U), f = x.f; if (!i) x.a = from; x.b = i + 1 < main.length ? main[i + 1].a : to; x.temps = []; x.ws = s.ws; x.w = {}; x.sum = full ? {} : { ...was.sum };
      for (const k of ['wind', 'vis', 'wx', 'sky']) x.w[k] = s[k] != null ? { t: s[k], own: true } : full ? { t: k === 'wx' ? '' : k === 'sky' ? 'Clouds not given' : k === 'vis' ? 'visibility not given' : 'Wind not given', own: true } : { t: was.w[k].t, own: false };
      if (s.wind != null) Object.assign(x.sum, { wind_direction: f.wind_direction, wind_speed: f.wind_speed }); if (s.vis != null) x.sum.visibility = f.visibility; if (s.wx != null) x.sum.wx_codes = f.wx_codes; if (s.sky != null) x.sum.clouds = f.clouds;
      const bec = /^BECMG (\d\d)(\d\d)\/(\d\d)(\d\d)/.exec(x.raw), len = bec ? ((bec[3] - bec[1]) * 24 + (bec[4] - bec[2]) + 744) % 744 : 0; if (len) { const e = tzEffective(), first = was && was.b <= was.a ? ['sky', 'vis', 'wx', 'wind'].filter(k => x.w[k].own && was.w[k].t && was.w[k].t !== x.w[k].t).map(k => k === 'wind' ? windy(was.w[k].t) : was.w[k].t).join(', ') : ''; x.till = x.a + len * HR; x.bec = `BECMG ${clock(x.a, e).replace(/[ZL]$/, '')}\u2013${clock(x.till, e)}`; x.first = first ? `, at first ${first}` : ''; }
      x.own = _tafMerge(full ? none : was.own, _tafOwn(f, full, U.visibility, U.wind_speed)); x.cat = x.own.vis == null && x.own.ceil == null && CAT.test(f.flight_rules) ? f.flight_rules : _catFrom(x.own.ceil, x.own.vis); was = x;
    });
    const rows = main.filter(x => x.b > x.a); if (!rows.length) return null;
    for (const t of temps) { const s = stated(t, U), h = rows.filter(r => r.a <= t.a).pop() || rows[0], e = tzEffective(), o = _tafMerge(h.own, _tafOwn(t.f, false, U.visibility, U.wind_speed)); t.text = [windy(s.wind), s.vis, s.wx, s.sky, s.ws].filter(Boolean).join(', ') || t.raw; t.label = `${tafTypeLabel(t.f)} ${clock(t.a, e).replace(/[ZL]$/, '')}\u2013${clock(t.b, e)}`; t.cat = _catFrom(o.ceil, o.vis); h.temps.push(t); }
    return { rows, temps, from, to, U };
  }

  const FLAME = '<svg viewBox="0 0 30 60" aria-hidden="true"><path fill="url(#spFl)" d="M15.6 1C17 13 27.4 24 27.4 39.5A12.4 15 0 0 1 2.6 39.5C2.6 29 13.4 17 15.6 1Z"/><path fill="url(#spFi)" d="M15.3 20C16 28 21.8 34 21.8 42.5A6.8 9.5 0 0 1 8.2 42.5C8.2 36 14 30 15.3 20Z"/><path fill="none" stroke="#2a1608" stroke-width="1.7" stroke-linecap="round" d="M15 60C15 55 14.6 51 15.8 47"/></svg>';
  const DISH = '<svg class="dish" viewBox="0 0 92 34" aria-hidden="true"><defs><radialGradient id="spFl" cx=".5" cy=".72" r=".72"><stop offset="0" stop-color="#FFF3C4"/><stop offset=".34" stop-color="#FFD25E"/><stop offset=".68" stop-color="#FF9326"/><stop offset="1" stop-color="#E2500C" stop-opacity=".55"/></radialGradient><radialGradient id="spFi" cx=".5" cy=".62" r=".62"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#FFF5CF"/><stop offset="1" stop-color="#FFD970" stop-opacity=".3"/></radialGradient><linearGradient id="spBr" x1="0" x2="1"><stop offset="0" stop-color="#6E4414"/><stop offset=".3" stop-color="#FCE3A4"/><stop offset=".55" stop-color="#C48A3A"/><stop offset=".85" stop-color="#8A5A20"/><stop offset="1" stop-color="#5E3A12"/></linearGradient></defs><path d="M76 13c12-6 18 7 6 11" fill="none" stroke="url(#spBr)" stroke-width="4"/><ellipse cx="46" cy="16" rx="42" ry="8" fill="#5E3A12"/><path d="M4 15C8 29 28 32 46 32S84 29 88 15C80 23 64 25 46 25S12 23 4 15Z" fill="url(#spBr)"/><ellipse cx="46" cy="14" rx="42" ry="8" fill="url(#spBr)"/><ellipse cx="46" cy="14" rx="33" ry="5.5" fill="#8A5A20"/></svg>';

  /* the candle stands in the forecast screen that is open; without a TAF it is taken away */
  function candle() {
    if (box && box.classList.contains('held') && box.offsetWidth) { candle.late = true; return; }      // not while the flame is in somebody's hand
    const pane = on && ['tab-taf', 'weather-taf-pane'].map(id).find(e => e && e.offsetWidth); if (!pane) { back(); return; } const c = forecast(); if (!c) { back(); if (box) box.remove(); fc = null; return; }
    const e = tzEffective(), named = (cat, t) => cat ? seal(cat).replace('alt=""', `alt="${t}${cat}"`) : '', say = w => w.t ? `<span${w.own ? '' : ' class="old"'}>${tie(w.t)}</span>` : '';
    const html = `<div class="sp-col"><div class="gone"></div>${DISH}<div class="wax"><i class="ticks"></i></div><div class="drips"><i></i><i></i><i></i></div>${c.temps.map(t => `<i class="during" data-c="${t.cat}"></i>`).join('')}${c.rows.map(x => { const z = second(x.a); return `<div class="pin"><b>${clock(x.a, e)}</b><small>${z ? clock(x.a, z) : ''}</small></div>`; }).join('')}<div class="grip" role="slider" tabindex="0" aria-label="Look ahead in the forecast"><span class="flame">${FLAME}</span></div></div>
      <svg class="joins" aria-hidden="true"><path/></svg><div class="spells">${c.rows.map((x, i) => `<div class="sp-block" data-i="${i}"><span class="sp-mini">${named(x.cat, '')}</span><small class="at">${clock(x.a, e)}</small><p class="n">${say(x.w.wind)}</p><p>${[say(x.w.vis), say(x.w.wx)].filter(Boolean).join(', ')}</p><p>${say(x.w.sky)}</p>${x.ws ? `<p class="ws">${tie(x.ws)}</p>` : ''}${x.bec ? `<p class="bec">${tie(x.bec + x.first)}</p>` : ''}${x.temps.map(t => `<p class="alt">${named(t.cat, '')}<b>${tie(t.label)}</b> ${tie(t.text)}</p>`).join('')}</div>`).join('')}</div>
      <p class="sees" aria-live="polite"></p><p class="hint">Pull the flame down: the hall shows the sky to come.</p><button type="button" class="sp-back" hidden>Back to now</button>`;
    const same = box && box.parentElement === pane && candle.html === html; fc = same ? Object.assign(fc, c) : c;
    if (!same) {
      if (!box) { box = make('div'); box.id = 'spellCandle'; if (window.ResizeObserver) new ResizeObserver(() => lay()).observe(box); else addEventListener('resize', () => lay()); if (document.fonts) document.fonts.ready.then(() => lay()); }
      if (pulled != null) back(); candle.html = html; box.innerHTML = html; $('.hint', box).hidden = !!get('efb_spell_pulled'); pane.append(box); hands();
    }
    const m = id('weather-metar-pane'); box.classList.toggle('after', !(m && m.classList.contains('ans-first'))); box.classList.toggle('still', still()); lay();
  }
  /* heights: an hour keeps its length; a block starts at its hour, or below the block before it if that one is long. A line leads to its hour */
  function lay() {
    if (!box || !fc || !box.offsetWidth || !$('.spells', box)) return; const c = fc, B = $$('.sp-block', box), H = B.map(e => e.offsetHeight), hours = (c.to - c.from) / HR; c.hr = clamp(Math.max(372, H.reduce((a, b) => a + b, 0)) / hours, 11, 27); c.high = hours * c.hr;
    const y = t => (t - c.from) / HR * c.hr, P = $$('.pin', box); let low = 0, d = '', free = -99;
    B.forEach((e, i) => { const p = y(c.rows[i].a), t = Math.max(p, low); e.style.top = `${t}px`; low = t + H[i]; e.classList.toggle('far', t - p > 20); d += t - p > 1.5 ? `M0 ${p}C9 ${p} 8 ${t} 17 ${t}` : `M0 ${p}H17`; const next = i + 1 < c.rows.length ? y(c.rows[i + 1].a) - p : 99, one = next < 33, up = Math.max(0, free - (p - 9)); P[i].style.top = `${p}px`; P[i].classList.toggle('one', one); P[i].style.setProperty('--up', `${up}px`); free = p + up + (one ? 9 : 24); });
    $$('.during', box).forEach((e, i) => { const t = c.temps[i]; e.style.top = `${y(t.a) + 2}px`; e.style.height = `${Math.max(4, y(t.b) - y(t.a) - 4)}px`; e.style.left = `${91 + 5 * c.temps.slice(0, i).filter(q => q.b > t.a).length}px`; });
    const all = Math.max(c.high, low); $('.sp-col', box).style.height = `${c.high}px`; $('.spells', box).style.height = `${all}px`; box.style.setProperty('--hr', `${c.hr}px`); box.style.setProperty('--high', `${c.high}px`); const j = $('.joins', box); j.style.height = `${all + 2}px`; $('path', j).setAttribute('d', d); burn(pulled, true);
  }
  /* the flame stands at t (ms), or at now. quiet: only the drawing, the hall and the seal stay */
  function burn(t, quiet) {
    const c = fc; if (!box || !c || !c.hr) return; const n = Date.now(), ended = n >= c.to, low = clamp(n, c.from, c.to - MIN); let at = low; if (t != null && !ended) { at = Math.min(Math.round(t / (10 * MIN)) * 10 * MIN, c.to - 10 * MIN); if (at <= low + 5 * MIN) { at = low; t = null; } } else t = null; pulled = t == null ? null : at;
    const y = ended ? c.high : (at - c.from) / HR * c.hr, G = $('.grip', box), i = ended ? -1 : c.rows.findIndex(x => at >= x.a && at < x.b), x = c.rows[i], z = second(at); $('.wax', box).style.height = `${Math.max(9, c.high - y)}px`; $('.gone', box).style.height = `${y}px`; G.style.top = $('.drips', box).style.top = `${Math.min(y, c.high - 9)}px`; $('.drips', box).hidden = c.high - y < 50; box.classList.toggle('out', ended); $('.sp-back', box).hidden = t == null;
    const time = `${fmtHM(at)}${z ? `, ${fmtHM(at, { eff: z })}` : ''}`, words = ended ? `This forecast ended at ${fmtHM(c.to)}.` : `${t != null ? time : n < c.from ? `From ${fmtHM(c.from)}` : `Now, ${fmtHM(n)}`}: ${[x.w.sky.t, x.w.vis.t, x.w.wx.t, windy(x.w.wind.t)].filter(Boolean).join(', ')}.${at < x.till ? ` ${x.bec}${x.first}.` : ''}${c.temps.filter(q => at >= q.a && at < q.b).map(q => ` ${tafTypeLabel(q.f)}: ${q.text}.`).join('')}`, S = $('.sees', box); if (S.dataset.t !== words) { S.dataset.t = words; S.innerHTML = tie(words); }
    G.setAttribute('aria-valuemin', 0); G.setAttribute('aria-valuemax', Math.round((c.to - c.from) / HR)); G.setAttribute('aria-valuenow', ((at - c.from) / HR).toFixed(1)); G.setAttribute('aria-valuetext', words); $$('.sp-block', box).forEach((e, k) => e.classList.toggle('now', k === i));
    const key = t == null ? 'now' : i + phaseAt(at, station()), was = burn.key; burn.key = key; if (quiet) return; aheadOf = t == null ? null : { cat: x.cat, text: `Forecast for ${time}` }; const b = place && $('.sp-seal', place), had = b && b.dataset.c; title(); if (key === was) return;
    if (t == null) { const r = now(); if (r) shine(r, .9); } else { shine({ ...reading(x.sum, c.U), phase: phaseAt(at, station()) }, .8); if (parseInt(was, 10) !== i) press($('.sp-mini', $$('.sp-block', box)[i])); } if (b && b.dataset.c !== had) stamp(b, true);
  }
  /* the flame goes back to now (another screen, a new report) */
  function back() { if (pulled == null && !aheadOf) return; pulled = null; aheadOf = null; burn.key = 'now'; const r = now(); if (r) shine(r, .9); title(); if (box && fc && box.offsetWidth) burn(null, true); }
  function hands() {
    const col = $('.sp-col', box), G = $('.grip', box), at = e => (e.clientY - col.getBoundingClientRect().top), move = y => { burn(fc.from + y / fc.hr * HR); if (pulled != null && !get('efb_spell_pulled')) { put('efb_spell_pulled', '1'); $('.hint', box).hidden = true; } }; let hold = null;
    G.addEventListener('pointerdown', e => { if (e.button) return; hold = at(e) - parseFloat(G.style.top || 0); try { G.setPointerCapture(e.pointerId); } catch (x) { } box.classList.add('held', 'byhand'); e.preventDefault(); G.focus({ preventScroll: true }); }); G.addEventListener('pointermove', e => { if (hold != null) move(at(e) - hold); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) G.addEventListener(n, () => { hold = null; box.classList.remove('held'); if (candle.late) { candle.late = false; candle(); } }); for (const n of ['touchstart', 'touchmove']) G.addEventListener(n, e => e.stopPropagation(), { passive: true });      // (the app would take it for a swipe to the next screen)
    col.addEventListener('click', e => { if (!e.target.closest('.grip')) move(at(e)); }); $('.spells', box).addEventListener('click', e => { const s = e.target.closest('.sp-block'), x = s && fc.rows[+s.dataset.i]; if (x) burn(Date.now() >= x.a ? null : x.a); }); $('.sp-back', box).addEventListener('click', () => { burn(null); G.focus({ preventScroll: true }); });
    G.addEventListener('blur', () => box.classList.remove('byhand')); G.addEventListener('keydown', e => { box.classList.remove('byhand'); const n = Date.now(), t = pulled == null ? clamp(n, fc.from, fc.to) : pulled, go = { ArrowDown: t + HR, ArrowRight: t + HR, ArrowUp: t - HR, ArrowLeft: t - HR, PageDown: (fc.rows.find(x => x.a > t) || {}).a || t, PageUp: (fc.rows.filter(x => x.a < t - 10 * MIN).pop() || {}).a, Home: null, Escape: null, End: fc.to }; if (!(e.key in go) || e.key === 'Escape' && pulled == null) return; e.preventDefault(); e.stopPropagation(); burn(go[e.key]); });
  }

  /* ================================================================ 9  THE MAP, an old chart: when it opens, ink spreads from the airports over the blank paper and the seals are pressed on. Then the wind of each report crosses the paper for a few
     seconds, at its own airport only (nothing is made up for the land between them), and again after the map was moved. Not over FAA charts and satellite pictures (there app.js draws the streaks of the other themes), not while the forecast slider or a route is in use */
  const leaf = () => { try { return _multiMapInstance; } catch (e) { return null; } }, plain = () => { try { return _mapStep === 0 && !_routeMode && mapBaseGet() === 'default'; } catch (e) { return false; } };
  const winds = () => { try { return mapWinds(); } catch (e) { return []; } };      // app.js: the same places, the same switch (Wind in the layers) as in every other theme
  let ink, blot, inked = 0, opening = 0;
  /* one blot with a ragged, soft edge, in a box of 256 x 256 */
  function blotOf() {
    const c = make('canvas'), x = c.getContext('2d'), n = 90, f = [3, 5, 8, 13, 21].map(k => [k, Math.random() * 6.3, .30 / Math.sqrt(k)]); c.width = c.height = 256; x.fillStyle = 'rgba(0,0,0,.17)';
    for (let j = 0; j < 14; j++) { x.beginPath(); for (let i = 0; i < n; i++) { const a = i / n * 6.2832, r = (124 - j * 3.4) * (.84 + f.reduce((s, q) => s + Math.sin(a * q[0] + q[1]) * q[2], 0) * .42); x[i ? 'lineTo' : 'moveTo'](128 + r * Math.cos(a), 128 + r * Math.sin(a)); } x.closePath(); x.fill(); }
    return c;
  }
  function chart(open) {
    const m = leaf(), el = m && m.getContainer && m.getContainer(); cancelAnimationFrame(inked); inked = 0; chart.more = false; if (ink) ink.width = 0; if (!on || quiet() || !el || !el.offsetWidth || !plain()) return;
    const P = m.getPane('spell') || m.createPane('spell'), c = ink || (ink = make('canvas', 'sp-chart')), x = c.getContext('2d'); P.style.zIndex = 350; P.style.pointerEvents = 'none'; if (c.parentElement !== P) P.append(c);      // above the paper, below every area, dot and seal
    if (!chart.hears) { chart.hears = true; m.on('movestart zoomstart', () => { if (!opening) { cancelAnimationFrame(inked); inked = 0; if (ink) ink.width = 0; } }); m.on('moveend', () => { clearTimeout(chart.again); if (!opening) chart.again = setTimeout(() => { if (!opening) chart(false); }, 420); }); }
    let w = 0, h = 0, d = 1, W = null, B = null, t1 = 0; const t0 = performance.now(), color = document.body.classList.contains('spell-moon') ? ['#161722', '240,217,168'] : ['#F3DEB9', '58,36,17'], long = open ? 7000 : 4500, full = chart.seen ? 700 : 1500;      // the first time slowly, later quickly
    const fit = k => { const p = m.containerPointToLayerPoint([0, 0]); c.style.cssText = `position:absolute;left:${p.x}px;top:${p.y}px;width:${el.clientWidth}px;height:${el.clientHeight}px`; if (w !== el.clientWidth || h !== el.clientHeight || d !== k) { w = el.clientWidth; h = el.clientHeight; d = k; c.width = Math.round(w * d); c.height = Math.round(h * d); } x.setTransform(d, 0, 0, d, 0, 0); };
    const where = k => m.latLngToContainerPoint(k.ll ? k.ll() : k.getLatLng()), busy = () => { const b = m._efbBase; return !b || !!(b.isLoading && b.isLoading()); };
    if (open) { opening = 1; clearTimeout(chart.done); chart.done = setTimeout(() => { opening = 0; el.classList.remove('sp-ink'); }, 4200); $$('.map-pin-wrap', el).forEach((e, i) => e.style.setProperty('--k', Math.min(i, 26))); el.classList.remove('sp-ink'); void el.offsetWidth; el.classList.add('sp-ink'); blot = blot || blotOf(); }
    const step = t => {
      if (!on || !el.offsetWidth || !plain()) { c.width = 0; inked = 0; return; } const T = t - t0;
      if (open && !t1) {      // blank paper; as soon as the pictures of the map are here (or after a moment) the blots grow
        fit(.6); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); x.fillStyle = color[0]; x.fillRect(0, 0, w, h);
        if (!B) { if (T < 220 || (busy() && T < 1500)) { inked = requestAnimationFrame(step); return; } const s = (() => { try { return _multiMapMarkers.map(where).filter(p => p.x > 0 && p.y > 0 && p.x < w && p.y < h).slice(0, 9); } catch (e) { return []; } })(); B = [...s, ...[[.16, .14], [.84, .2], [.5, .5], [.14, .62], [.86, .7], [.4, .92]].map(q => ({ x: q[0] * w, y: q[1] * h }))].map((p, i) => ({ x: p.x, y: p.y, d: i < s.length ? i * .035 : .22 + Math.random() * .2, a: Math.random() * 6.3 })); B.t = t; }
        const q = (t - B.t) / full, far = Math.hypot(w, h) * .62; x.globalCompositeOperation = 'destination-out'; for (const b of B) { const k = clamp((q - b.d) / (1 - b.d)), r = far * (.12 * Math.sqrt(k) + .88 * k * k); if (r > 1) { x.save(); x.translate(b.x, b.y); x.rotate(b.a); x.drawImage(blot, -r, -r, 2 * r, 2 * r); x.restore(); } }
        if (q >= 1) { t1 = t; chart.seen = true; } inked = requestAnimationFrame(step); return;
      }
      if (!t1) t1 = t; if (!W || chart.more) { const had = new Map((W || []).map(o => [o.id, o])); chart.more = false; W = winds().map((o, i) => { const b = had.get(o.id); return { ...o, few: o.few ? .62 : 1, t: b ? b.t : t, s: b ? b.s : (o.few ? [-.5, .5] : [-2, -1, 0, 1, 2]).map(n => ({ n, p: (i * .37 + (n + 2) * .382) % 1, w: (Math.random() - .5) * 6, z: 1800 + Math.random() * 500 })) }; }); } const q = (t - t1) / long; if (q >= 1 || !W.length) { c.width = 0; inked = 0; return; }
      fit(Math.min(2, devicePixelRatio || 1)); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); x.lineCap = 'round'; const last = clamp((1 - q) * long / 1100);
      for (const o of W) {
        const p = where(o); if (p.x < -90 || p.y < -90 || p.x > w + 90 || p.y > h + 90) continue; const far = clamp(86 + o.v * 2, 86, 160) * o.few, len = clamp(16 + o.v, 16, 48) * o.few; x.save(); x.translate(p.x, p.y); x.rotate(o.a);      // now "up" is where the wind goes
        for (const s of o.s) { const u = ((t - t1) / s.z + s.p) % 1, y = (.5 - u) * far, X = s.n * 14 * o.few + s.w, a = Math.sin(u * Math.PI) * clamp((t - o.t) / 500) * last * (o.few < 1 ? .6 : .8), g = x.createLinearGradient(0, y + len / 2, 0, y - len / 2); g.addColorStop(0, `rgba(${color[1]},0)`); g.addColorStop(1, `rgba(${color[1]},${a.toFixed(3)})`); x.strokeStyle = g; x.lineWidth = o.few < 1 ? 1.3 : 1.7; x.beginPath(); x.moveTo(X, y + len / 2); x.quadraticCurveTo(X + Math.sin(u * 5 + s.p * 9) * len * .07, y, X, y - len / 2); x.stroke(); }
        x.restore();
      }
      inked = requestAnimationFrame(step);
    }; step(t0);
  }

  /* ================================================================ 10  WHAT THE APP TELLS (spellTell in app.js) */
  const TELL = {
    /* a report is on the screen (a new one, or the same again after the refresh button): the sky follows, the quill writes what is new, else the seal is pressed once more */
    metar(icao) {
      if (icao !== TELL.icao) { TELL.icao = icao; aheadOf = pulled = null; burn.key = 'now'; }      // a flame that was pulled down stays there while the same airport is refreshed
      const r = now(), b = place && $('.sp-seal', place), had = b && b.dataset.c, m = metar(), same = asked != null && m && m.raw === asked; asked = null; if (r && pulled == null) shine(r, 1.2); title(); if (said && said.classList.contains('say')) tells();
      if (b && !place.hidden && (b.dataset.c !== had || same)) stamp(b, true); soon(380);
    },
    taf() { candle(); }, zone() { candle(); }, tab() { candle(); title(); enter(); }, pane() { candle(); title(); enter(); }, figures() { signs(); }, map() { chart(true); }, wind() { if (inked) chart.more = true; else if (!opening) chart(false); }, refresh() { const m = metar(); asked = m ? m.raw : ''; cast(); }, post(step) { post(step); }, sent() { send(); }, decoded(open) { decoded(open); }
  };
  let asked = null;      // the refresh button was tapped while this report was on the screen
  addEventListener('click', e => { if (on && e.target.closest && e.target.closest('.top-bar [onclick="loadData(true)"]')) TELL.refresh(); }, true);      // before the app itself answers the tap
  S.hear = (what, x) => { if (on && TELL[what]) TELL[what](x); };
  /* a sign in front of each of the four large figures; the app draws them anew with every report */
  function signs() {
    const r = now(), wx = r && r.wx; for (const box of $$('.mans')) { const L = $$('.ma-tile .ma-l', box); if (L.length !== 4 || $('.sp-sign', box)) continue; const n = ['wind', 'plane', /TS/.test(wx) ? 'storm' : /SN/.test(wx) ? 'snow' : /RA|DZ|SH/.test(wx) ? 'rain' : 'fog', !r || r.cover !== 'CLR' || !/\b(CLR|SKC|CAVOK|NSC|NCD)\b/.test(metar().raw) ? 'cloud' : r.phase === 'night' ? 'moon' : 'sun']; L.forEach((l, i) => l.insertAdjacentHTML('afterbegin', sign(n[i]))); }
  }

  /* ================================================================ 11  THE OPTIONS IN SETTINGS, under App Theme while the theme is worn. Kept on this device; the first choice of each is the default (nothing stored) */
  const OPT = {
    paper: ['Paper', [['candle', 'Candlelight'], ['moon', 'Moonlight'], ['auto', 'Follow phone']]], film: ['Startup film', [['day', 'Full once a day'], ['short', 'Always short'], ['off', 'None']]],
    hall: ['The hall behind the app', [['live', 'It lives'], ['still', 'Still picture']]], small: ['Small spells: quill, wand, owl and sparks', [['on', 'On'], ['off', 'Off']]]
  };
  const chosen = k => { const v = get('efb_spell_' + k), L = OPT[k][1]; return L.some(x => x[0] === v) ? v : L[0][0]; };
  function options() {
    const e = id('spellOptions'); if (!e) return; e.hidden = !on; if (!on) { e.textContent = ''; return; }
    if (!e.firstChild) {
      e.innerHTML = `<details class="set-fold"><summary><span class="sf-title">🪄 Spellbound options</span><span class="sf-cur"></span><span class="sf-arrow" aria-hidden="true">▾</span></summary><div class="sf-body">${Object.keys(OPT).map(k => `<div class="so-l" id="so-${k}">${OPT[k][0]}</div><div class="appearance-seg" role="group" aria-labelledby="so-${k}">${OPT[k][1].map(o => `<button type="button" data-k="${k}" data-v="${o[0]}">${o[1]}</button>`).join('')}</div>`).join('')}<button type="button" class="tool-btn so-play">Play the film</button><p class="so-n" aria-live="polite"></p></div></details>`;
      $('details', e).addEventListener('toggle', options); $('.sf-body', e).addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) b.dataset.k ? choose(b.dataset.k, b.dataset.v) : playFilm(); });
    }
    for (const b of $$('button[data-k]', e)) { const y = chosen(b.dataset.k) === b.dataset.v && !(b.dataset.k === 'hall' && still() !== (b.dataset.v === 'still')); b.classList.toggle('on', y || (b.dataset.k === 'hall' && still() && b.dataset.v === 'still')); b.setAttribute('aria-pressed', b.classList.contains('on')); }
    const slow = +get('efb_spell_slow') >= 2, no = !still() && show && show.why; $('.sf-cur', e).textContent = OPT.paper[1].find(o => o[0] === chosen('paper'))[1]; $('.so-play', e).hidden = !(show && show.live) || still();
    $('.so-n', e).textContent = (reduced() ? 'Reduce Motion is on: nothing moves and the app opens without a film. ' : slow ? 'The moving hall was too slow on this device, so a picture stands in and the app opens without a film. Tap “It lives” for another try. ' : no ? 'This browser cannot draw the moving hall, so a picture stands in. '
      : still() ? 'With the still picture the app opens without a film. ' : `The first film of the day takes about ${Math.round(window.Spell ? window.Spell.FILM.dur + 1 : 7)} seconds, the short one about 4; a tap ends it. The hall rests after 45 seconds without a touch. `) + 'The ceiling shows the sky of the report on the screen. Startup Aircraft and Startup film further down belong to the other themes.';
  }
  function choose(k, v) {
    put('efb_spell_' + k, v === OPT[k][1][0][0] ? null : v); if (k === 'paper') { setTheme('spellbound'); early(); } if (k === 'hall') { put('efb_spell_slow', null); hallNow(); if (box) box.classList.toggle('still', still()); setTimeout(keep, 3000); } options(); setTimeout(options, 1500);
  }
  function playFilm() { if (!show || !show.live || still()) return; if (typeof closeSettingsHub === 'function') closeSettingsHub(); film(false, true, null); }

  /* ================================================================ 12  PUTTING THE THEME ON AND TAKING IT OFF */
  /* The theme's big files on this device, once, in a cache of their own (sw.js gives them out): an app update does not fetch them again, and the theme starts without a connection.
     Of the still pictures only what this device needs: all eight of its orientation with the still hall, else those that were shown. REV: see SPELL_REV in sw.js. */
  const REV = 'f56e0fa8', FILES = ['alegreya-400', 'alegreya-700', 'alegreya-sans-500', 'alegreya-sans-700', 'fell', 'fell-sc', 'fondamento'].map(n => `font/${n}.woff2`).concat(['paper', 'night', 'sheet-light', 'sheet-dark', 'strip-light', 'strip-dark', 'bezel', 'pointer', 'quill', 'wand', 'owl', 'logo', ...['VFR', 'MVFR', 'IFR', 'LIFR'].flatMap(c => ['seal-' + c, 'seal-s-' + c])].map(n => `img/${n}.webp`));
  async function keep() {
    const c = navigator.connection; if (!on || keep.busy || !window.caches || window.__EFB_SKIP_SW || (c && c.saveData)) return; keep.busy = true;
    try {
      const name = 'metar-go-spell-' + REV, store = await caches.open(name), shown = stage && $('.poster', stage).dataset.n;
      for (const f of FILES.concat(still() ? ['clear', 'day', 'dusk', 'few', 'fog', 'rain', 'snow', 'storm'].map(n => `img/still-${pic()}${n}.webp`) : ['hall-data.js', ...(shown ? [shown.slice(12)] : [])])) {      // one after the other: never in the way of the weather
        const u = '/spellbound/' + f; if (await store.match(u)) continue; const r = await fetch(u + (f === 'hall-data.js' ? V : ''), { cache: 'force-cache' }); if (!r.ok) throw new Error(u); await store.put(u, r);
      }
      put('efb_spell_ready', REV); for (const k of await caches.keys()) if (k.startsWith('metar-go-spell-') && k !== name) await caches.delete(k);
    } catch (e) { if ((keep.n = (keep.n || 0) + 1) < 4) setTimeout(keep, 60000); }      // no connection or no room: three more tries, then at the next start
    keep.busy = false;
  }
  let minute = 0;
  /* the pictures of the sheet, before the first sheet comes up: else its torn edge would follow a moment after the paper */
  function early() { const d = document.body.classList.contains('spell-moon') ? 'dark' : 'light'; early.p = ['sheet-' + d, 'strip-' + d].map(n => { const i = new Image(); i.src = IMG + n + '.webp'; if (i.decode) i.decode().catch(() => { }); return i; }); }
  S.wear = want => {
    if (want && getComputedStyle(document.documentElement).getPropertyValue('--spell').trim() !== '1') want = false;      // look.css is not there: leave the app in the base theme's own look
    if (!want && L && L.on) failed('off');      // taken away during a start (the server's list or another device says so), while the film plays or is still being prepared: the app opens the usual way
    if (want === on) { if (on) title(); return; } on = want; clearInterval(minute);
    if (!on) { if (root.classList.contains('spell-film')) failed('off'); clearTimeout(arrive.t); root.classList.remove('spell-intro'); if (show) { if (show.mode === 'film') show.rest(); show.pause(true); } if (stage) stage.remove(); pulled = aheadOf = null; for (const e of [place, fly, box, ink, $('.sp-still')]) if (e) e.remove(); $$('.sp-sign').forEach(e => e.remove()); options(); return; }
    build(); if (!stage.isConnected) document.body.prepend(stage); const r = now(); if (r) shine(r, 0); else poster(); title(); signs(); fetchHall(); early(); options(); setTimeout(keep, 9000); setTimeout(() => { if (!calm()) air(); }, 5000); candle(); minute = setInterval(() => { if (document.hidden) return; title(); candle(); }, 30000);
  };

  /* ================================================================ 13  AT A START: index.html loads this file first, then hall-data.js and hall.js. The app itself is not there yet. */
  if (L) {
    const s = first = saved(L.icao), age = s && ageOf(s.m); if (s && s.m && age != null && age < 180) s.r = { ...reading(s.m), phase: phaseAt(Date.now(), s.st) }; else if (s) s.m = null;      // an older report says nothing about the sky now
    shine(s && s.r || { wind: [0, 4], sm: 10, base: null, cover: 'FEW', wx: '', phase: phaseAt(Date.now(), s && s.st) }, 0);
    L.play = { ready() { if (show) show.release(); }, skip() { if (show) show.skip(); }, stop() { if (root.classList.contains('spell-film') && show) { show.release(); show.skip(); } } };
    if (L.still) { const b = id('launchScreen'); if (b) b.prepend(make('div', 'sp-still', `<img src="${$('.poster', stage).src}" alt="" decoding="sync"><img class="logo" src="${IMG}logo.webp" alt="METAR GO" decoding="sync">`)); }
  }
  if (document.body && document.body.classList.contains('theme-spellbound')) S.wear(true);
})();
