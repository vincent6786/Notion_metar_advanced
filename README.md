# METAR GO

<div align="center">
  <img src="https://raw.githubusercontent.com/vincent6786/Notion_metar_advanced/main/app-icon.png" alt="METAR GO Logo" width="120"/>
  
  ### Training Edition · v5.7.30
  
  **Aviation Weather Viewer & Electronic Flight Bag**
  
  A Progressive Web App for pilots — real-time METAR/TAF, runway wind analysis, NOTAM/SIGMET link-outs, live ATC audio, interactive weather map, and a full suite of 12 aviation tools (11 tool cards plus My Resources). Built for student pilots and flight training.
</div>

---

## 📋 Overview

METAR GO is a mobile-first aviation weather app built entirely in vanilla JS/HTML/CSS and deployed as a PWA on Vercel. It fetches live weather from multiple sources, decodes and visualises it for quick cockpit decision-making, and bundles 12 aviation tools in an overlay panel. All settings — favorites, theme, personal minimums, resources — sync across devices via PIN-based cloud backup.

Primary coverage airports: **RCTP, RCSS** (Taiwan), plus airports in Japan, Korea, Hong Kong, and **KMHR** (US training base).

---

## ✨ Features

### 🌤️ Weather Data
- **METAR & TAF** from AVWX with 9-key round-robin rotation and 10-minute client-side caching
- **24-hour meteogram** from Open-Meteo — temperature, dewpoint, wind arrows, weather icons
- **Smarter 24H Trend strips** — hour-aligned rows under the meteogram: model flight category vs TAF (with disagreement flag), wind vs your personal minimums and selected runway, and low/mid/high cloud cover; tap an hour for details (model estimates, advisory only)
- **Open-Meteo Location Detail panel** — tap **+ MORE** next to the Advisory badge for visibility, cloud cover, humidity, CAPE (convective risk), precipitation, and FL340 jet-stream winds
- **Winds Aloft** table — 925 / 850 / 700 / 500 hPa pressure-level data from Open-Meteo with ISA deviation
- **NOTAMs** — link-out button to the FAA NOTAM Search (copies the current ICAO to the clipboard); no in-app NOTAM data
- **SIGMET / AIRMET** — link-out buttons to AWC SIGMET/AIRMET and AWC Graphical Forecasts (G-AIRMET), plus a "Local authority (non-US)" button resolved from the airport's ICAO prefix; no in-app SIGMET data
- **Flight category badges** — VFR / MVFR / IFR / LIFR with tap-to-open legend
- **Trend indicators** — ↗ ↘ → comparing current reading against ~1 hour ago for wind, visibility, and ceiling
- **Go / No-Go timeline** — hourly strip in the Tools tab (compact summary label under the TAF bar) that checks each forecast hour against your personal minimums (GO / MARGINAL for TEMPO-PROB-only issues / NO-GO), with a departure time and duration picker and a plain-language summary of your planned window. Planning aid only. Starts with a **NOW (METAR)** row: the current raw METAR with the elements that break your minimums highlighted in red, a GO / NO-GO chip, and a NOW cell in the hourly strip
- **Dashboard** — shows the total airport count; forecasts (TAF) refresh once older than 30 minutes
- **Ceiling card** — correctly identifies the actual ceiling layer (BKN/OVC/VV), not just the lowest cloud entry
- **Raw METAR highlights** — gusts (red), low visibility (purple), thunderstorm/heavy precip (orange)
- **SPECI / COR badge** — animated badge on special or corrected observations

### 🛫 Runway & Wind Analysis
- **Interactive wind rose** — headwind (green) / tailwind (red) relative to selected runway; auto-picks optimal headwind runway by evaluating both ends of every runway pair
- **Runway wind components** — headwind/tailwind and crosswind for every runway; ⚠ LIMIT badge when personal crosswind limit is exceeded
- **Magnetic variation** — from AVWX station record
- **Sky cover visualisation** — animated cloud icons scaled to coverage (FEW → OVC), sorted by altitude

### 📡 ATC & Communications
- **Live ATC audio** — in-app streams for RCTP (5), RCSS (3), and other Taiwan airports via TWATC.net; LiveATC.net search for all others
- **CRAFT clearance scratchpad** — auto-saves between sessions
- **Airport frequencies** — three-layer fallback: built-in DB (8,341 airports from OurAirports) → AVWX → aviationweather.gov
- **ATIS/AWOS phone numbers** — built-in for Taiwan airports; AirNav link for others
- **Emergency squawk codes** — always-visible quick reference (7700, 7600, 7500, 1200, 2000)
- **US airport resources** — AirNav, iFlightPlanner (Sectional + IFR Low), 1800wxbrief links auto-update per ICAO

### ℹ️ Info Tab
- **Pressure Altitude, Density Altitude, ISA Deviation** cards with tap-to-detail formula breakdowns (×30 ft/hPa, ×120 ft/°C)
- **Sunrise / Sunset** — NOAA algorithm, tap to toggle UTC ↔ local
- **Relative Humidity** — orange (< 30% dry), blue (> 80% humid), fog risk indicator

### 🛠 Aviation Tools (12 tools in overlay panel)

| Tool | Description |
|------|-------------|
| **Unit Converter** | 10 categories — distance, altitude, speed, temp, pressure, fuel volume, weight, fuel flow, energy, power |
| **E6B Flight Computer** | Density altitude, TAS, cloud base, freezing level from indicated altitude / IAS / QNH / OAT / dewpoint |
| **METAR Decoder** | In-app field-by-field METAR decoder via e6bx.com; auto-fills from the currently loaded airport |
| **Great Circle Distance** | Two ICAO codes → great circle distance + initial track bearing with Leaflet map |
| **Crosswind Calculator** | Visual compass (drag) + type-in mode; headwind/tailwind + crosswind with gust components |
| **VFR Airspace Minimums** | Quick-reference card — visibility and cloud clearance by FAA airspace class (B/C/D/E/G) |
| **Weather Terms** | Searchable METAR weather codes, intensity prefixes, descriptors, wind barb SVG examples |
| **Abbreviations** | Searchable dictionary — ICAO/FAA/general aviation acronyms (~1,496 entries) |
| **My Resources** | Personal reference library — save custom links, notes up to 20 items, cloud-synced |
| **Morse Code Trainer** | Learn, Listen, Quiz, Words modes — includes VOR idents (TPE, LAX, SFO…), adjustable WPM |
| **E6B Trainer** | Interactive UND E6B simulator — wind correction, fuel burn, time/distance |
| **Training Area** | 6-topic 1:60 Rule & Wind Triangle trainer with REF / CALC / EXAMPLES / QUIZ modes |

#### Training Area Topics
| Topic | Content |
|-------|---------|
| **Course Correction** | Track Error (TE), Closing Angle (CA), Direct-to-Waypoint (TE+CA), Double Track Error |
| **Wind Correction** | CWC / LWC with sine shortcuts, WCA formula, ground speed estimation |
| **Top of Descent** | TOD distance (ΔAlt ÷ 300 for 3°), height-at-range glideslope checks |
| **Rate of Descent** | V/S from FPA (GS × 5 shortcut), gradient → V/S, constant-rate descent planning |
| **Wind Triangle** | Vector solver in 3 modes: Find TH/GS, Find TT/GS, Find Wind; live canvas visualisation + variation → MH/MC |
| **Altitude** | PA (field elevation + QNH correction), True Altitude (0.4%/°C air column), Density Altitude (PA + ISA dev × 120 ft/°C) |

### 🎨 Themes
Six app-wide themes — selection persists and syncs to cloud backup:

| Theme | Style |
|-------|-------|
| **Default** | Dark (#000 background, blue accent) |
| **Cockpit Night** | Monochrome red-on-black for night vision preservation |
| **Sectional (VFR)** | Warm parchment tones inspired by FAA Sectional Charts |
| **IFR Enroute** | Deep navy inspired by IFR Low Altitude Enroute Charts |
| **Phosphor (CRT)** | Green-on-black retro terminal with text glow |
| **High Contrast** | Maximum readability — white-on-black, 2px borders |

### 📊 Multi-Airport Dashboard
- Track up to 8 airports simultaneously with auto-refresh every 5 minutes
- Two card styles: **Raw** (highlighted METAR string) or **Detailed** (decoded wind, vis, cloud, temp, pressure, RH, TAF badge)
- IATA-to-ICAO auto-resolution (e.g. JFK → KJFK)
- Tap any card to load full data; drag handles to reorder
- Cloud-synced airport list
- **Map forecast slider** — slide the dashboard map from now to +12 h in 30-minute steps; pins follow each airport's TAF (model estimate from Open-Meteo, shown faded with an "M", where there is none)
- **Route briefing** — pick 2–5 airports, a departure time and flight time; each stop is checked against your minimums at its ETA (planning aid only)

### 🗺️ Weather Map
- **Interactive Windy map** centered on the loaded airport — no API key required
- **9 overlay layers**: Wind, Rain, Gusts, Temperature, Clouds, Pressure, Turbulence (CAPE), Fog, Lightning
- **Flight level selector**: SFC / FL050 / FL100 / FL180 / FL300 / FL390 — visualise winds aloft at any cruise altitude
- **Live Traffic mode**: one-tap toggle to ADS-B Exchange real-time aircraft positions centered on the airport

### 🌍 World Clock
- Live local times with UTC offset for any ICAO code
- Timezone auto-resolved from coordinates
- Optional cloud sync of city list

### ⚙️ Settings & Cloud Backup
- **PIN-based cloud sync** (4–6 digits) via Upstash Redis — no account needed
- Synced keys: favorites, default airport, preferred runway, theme, personal minimums, multi-airport list, world clock cities, unit preferences, My Resources
- **IndexedDB + localStorage dual persistence** with iOS purge recovery and 23-hour keep-alive (single timer, no stacking)
- **Per-user access codes** with admin panel (in-app + admin.html)
- **Per-IP rate limiting** on PIN attempts and weather API calls

### 👥 Admin Panel (admin.html + in-app)
- Live user search by name or code
- Status filter chips — All / Active / Revoked with live counts
- Sort by Code, Name, Most Calls, Newest
- API key usage dashboard with per-key progress bars
- Tool visibility toggles — hide/show tools per-deployment
- User drawer: edit name, copy invite message, revoke/restore/delete with proper error handling

### 📱 Progressive Web App
- **Service worker** with static asset precaching and network-first API cache (API routes correctly routed)
- **Swipe navigation** between tabs with gesture lock (distinguishes horizontal swipe from vertical scroll)
- **Safe area support** — notch, home indicator, landscape insets
- **Offline mode** — cached data served with age badge and retry banner
- **Auto-refresh** — 10-minute interval + `visibilitychange` refresh on app reopen (force-refresh if > 1hr stale)

### 🔄 Personal Minimums & GO/NO-GO
- Four profiles: **SOLO**, **DUAL**, **CUSTOM**, **KMHR**
- Crosswind, ceiling, and visibility limits per profile
- Live GO ✅ / NO-GO ⛔ check against current METAR
- Optional red NO-GO banner at top of screen

---

## 🛠️ Technology Stack

### Frontend
- **Vanilla JS / HTML5 / CSS3** — zero framework dependencies
- **Canvas API** — wind rose, crosswind compass, meteogram, wind triangle visualisation
- **Leaflet.js** — Great Circle distance map and dashboard map (CARTO dark basemap tiles via API key, 5M requests/month free; the key is stored only in the Vercel env var `CARTO_TILE_KEY` and served by `/api/map-config`; falls back to keyless Esri dark tiles; tiles are cached by the service worker)
- **Web Audio API** — Morse code trainer tones
- **CSS custom properties** — theme engine (`:root` variables overridden per theme class)
- **IndexedDB + localStorage** — dual-layer client persistence

### Backend (Serverless on Vercel)
- **Node.js** serverless functions (10 API routes)
- **Upstash Redis** — cloud settings, API key rotation pointer, rate limiting, API stats, access code registry

### Data Sources

| Source | Data |
|--------|------|
| **AVWX API** (9 free-tier keys, round-robin) | METAR, TAF, station info, frequencies, nearby stations |
| **Open-Meteo** | 24h meteogram, pressure-level winds aloft |
| **aviationweather.gov** | Frequency fallback, SIGMET/G-AIRMET link-outs |
| **CARTO basemaps** | Dark map tiles (API key in Vercel env var `CARTO_TILE_KEY`, 5M requests/month free; Esri dark tiles as fallback) |
| **OurAirports CSV** | Built-in frequency database (8,341 airports, ~24,913 entries) |
| **TWATC.net** | Live ATC audio streams (Taiwan) |

---

## 📁 Project Structure

Vercel serves only `public/` as static files; `api/` holds the serverless functions.

```
metar-go/
├── public/
│   ├── index.html            # Main application (single-page)
│   ├── styles.css            # Global styles + 6 theme definitions
│   ├── manifest.json         # PWA manifest
│   ├── sw.js                 # Service worker (precache + API cache)
│   ├── maintenance.html      # Maintenance mode landing page
│   ├── admin.html            # Standalone admin panel (search, filter, sort)
│   ├── init.js               # Boot sequence, launch screen flash prevention
│   ├── core.js               # Storage, cloud sync, weather parsing, display, admin panel
│   ├── app.js                # UI logic, tabs, themes, minimums, dashboard, swipe nav
│   ├── tools-extension.js    # Tool overlay system
│   ├── airport-db.js         # Airport coordinate/runway database
│   ├── airportfrequencies.js # Frequency database (8,341 airports, ~24,913 entries)
│   ├── metar-db.js           # METAR abbreviations (~1,496 entries)
│   ├── icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
│   ├── plane.png             # Launch screen image
│   └── diamond.png           # Great Circle map marker
│
├── api/
│   ├── weather.js            # Weather proxy + AVWX key rotation
│   ├── atis.js               # D-ATIS proxy
│   ├── settings.js           # Cloud settings CRUD + registry
│   ├── access.js             # Access code validation + admin actions
│   ├── api-stats.js          # Daily usage stats per key
│   ├── my-usage.js           # Per-user usage and limits
│   ├── status.js             # Maintenance status + passcode check
│   ├── check-frame.js        # Iframe-embeddability probe
│   └── package.json
│
├── app-icon.png              # Logo used at the top of this README
├── package.json              # Dependencies (@upstash/redis)
└── vercel.json               # Route rewrites for API endpoints
```

> **Note:** Only `public/` is served as static files, so app images (icons, `plane.png`, `diamond.png`) live in `public/` and are referenced by root-relative paths.

---

## 🚀 Setup

### Prerequisites
- Node.js 18+
- Vercel account
- Upstash Redis database
- At least 1 AVWX API key (supports up to 9)

### Environment Variables (Vercel)

```env
# Upstash Redis
KV_REST_API_URL=...
KV_REST_API_TOKEN=...

# AVWX API keys (round-robin, 1–9)
AVWX_KEY_1=...
AVWX_KEY_2=...
# ... up to AVWX_KEY_9
AVWX_DAILY_LIMIT=4000   # per-key daily cap

# Access control
ACCESS_GATE_ENABLED=true
ADMIN_ACCESS_CODE=...
ADMIN_PASSCODE=...
IP_HOURLY_LIMIT=200
VALIDATE_HOURLY_LIMIT=60

# CORS
ALLOWED_ORIGIN=https://your-domain.vercel.app

# Maintenance mode (optional)
MAINTENANCE_MODE=false
MAINTENANCE_BYPASS_KEY=...
```

### Local Development

```bash
git clone <repo-url>
cd metar-go
npm install
npx vercel dev    # runs at http://localhost:3000
```

### Deploy

```bash
git add -A && git commit -m "feat: description of changes"
git push origin main
```

When releasing, keep `APP_VERSION` in `public/index.html` and `CACHE_VERSION` in `public/sw.js` in sync (updated manually).

---

## 🔌 API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/weather?station=RCTP&type=metar` | GET | METAR / TAF / station / nearby / search via AVWX with key rotation |
| `/api/atis` | GET | D-ATIS proxy (datis.clowd.io, US airports), access-code gated |
| `/api/settings` | GET / POST / DELETE | Restore (`?pin=`), save `{pin, key, value}`, or delete cloud settings for a PIN |
| `/api/access` | POST | Validate / create / list / update / revoke / delete access codes |
| `/api/api-stats` | POST | Daily AVWX key usage stats (admin password required) |
| `/api/my-usage` | GET | The caller's own daily/hourly usage and configured limits |
| `/api/status` | GET / POST | GET returns `{maintenance, env}`; POST verifies the maintenance passcode |
| `/api/map-config` | GET | Returns the CARTO map tile URL built from the `CARTO_TILE_KEY` env var (access-code gated when the gate is on) |
| `/api/awos-live` | GET | `?icao=KXXX` → `{available, url}`: whether `https://<icao>.awos.live` exists (cached 7 d yes / 3 d no) |
| `/api/obs-history` | GET | `?icao=RCTP` → `{icao, obs:[{t, cat, temp, dewp, wdir, wspd, wgst, visSM, ceilFt, altim}]}`: last ~7 h of METARs from aviationweather.gov, oldest first (cached 10 min; no AVWX call; access-code gated when the gate is on) |
| `/api/check-frame` | GET | Probes a URL for iframe embeddability (X-Frame-Options / CSP frame-ancestors) |

---

## 📝 Changelog

### v4.8.0 — Weather Map Tab
- **Feature:** New **MAP tab** — interactive Windy weather map (iframe embed, no API key required) auto-centered on the loaded airport
- **Feature:** **9 overlay layers** — Wind, Rain, Gusts, Temperature, Clouds, Pressure, Turbulence (CAPE), Fog, Lightning; replaced WAVES with aviation-relevant overlays
- **Feature:** **Flight level selector** — SFC / FL050 (~850 hPa) / FL100 (~700 hPa) / FL180 (~500 hPa) / FL300 (~300 hPa) / FL390 (~200 hPa); select pressure level to inspect winds and temperature at cruise altitude
- **Feature:** **Live Traffic toggle** — switches the map iframe to ADS-B Exchange, showing real-time aircraft positions centered on the airport; weather controls hide automatically in traffic mode
- **Feature:** **⊕ re-center button** — snaps the map back to the current airport's coordinates at any time

### v4.7.13 — Runway Fix & Open-Meteo Detail Panel
- **Fix:** Runway auto-selection now evaluates **both ends** of every runway pair. Previously only `ident1` was scored, which could result in selecting a tailwind runway when the opposite end had a clear headwind advantage. The cosine headwind calculation now runs for both `ident1` and `ident2`, and the higher-scoring end is selected.
- **Feature:** **Open-Meteo Location Detail panel** — a `+ MORE` button appears next to the `⚠️ ADVISORY only` badge on the 24H Trend. Tapping opens a bottom-sheet showing the current-hour model snapshot: estimated visibility (SM), cloud cover (%), relative humidity (%), CAPE with colour-coded convective risk (amber >500 J/kg, red >1,000 J/kg), precipitation rate (mm/h), and FL340 jet-stream wind & temperature.
- Expanded Open-Meteo API request to fetch `relative_humidity_2m`, `cloud_cover`, `cape`, `precipitation`, `visibility`, `windspeed_250hPa`, `winddirection_250hPa`, `temperature_250hPa` alongside existing data — single API call, no additional network requests.

### v4.5.0 — Bug Fix & Admin Overhaul
- **Fix:** Ceiling card (`mCeil`) now correctly shows the actual ceiling layer (BKN/OVC/VV) instead of always defaulting to the lowest cloud entry
- **Fix:** Service worker now correctly routes `/api/access` and `/api/api-stats` through network-first strategy (was treated as static asset cache — could serve stale validation responses)
- **Fix:** `Storage._startKeepAlive()` no longer stacks intervals on repeated `setMode()` calls
- **Fix:** In-app admin `drawerToggleStatus` and `drawerDelete` now check API response before closing — previously silently succeeded even on server errors
- **Fix:** `secureFetch` client cache threshold aligned to 10 min (was 5 min, comment said 10 min — every auto-refresh was a wasted network call)
- **Fix:** Training Area — Ceiling calculator uses field elevation for Pressure Altitude (was incorrectly using indicated altitude when both were entered)
- **Fix:** Training Area — Quiz score now resets on topic switch; quiz mode entry always shows "Start Quiz" fresh
- **Fix:** Training Area — Wind example corrected: 360°−220°=**140°**, not 40°
- **Fix:** Training Area — Sine shortcut range corrected to 20°–80° (formula breaks down at 10°)
- **Improvement:** Training Area quiz — Enter key submits answer; correct answers auto-advance after 1.4s
- **Improvement:** Admin panel (`admin.html`) — live search, status filter chips, sort controls, user count badge, hot-call highlighting
- **Improvement:** `renderHistory` slice cap fixed 6→5 to match `addToHistory` max

### v4.4.0 — My Resources + METAR Decoder
- My Resources tool — save links and notes, cloud-synced, up to 20 items
- METAR Decoder powered by e6bx.com with auto-fill from loaded airport

### v4.3.x — Training Area
- Training Area tool with 6 topics (Course, Wind, TOD, ROD, Wind Triangle, Altitude)
- REF / CALC / EXAMPLES / QUIZ modes per topic
- Wind triangle canvas visualisation with 3 solve modes

### v4.2.x — Theme System
- Six CSS themes with cloud backup via `efb_theme`
- Admin tool visibility system via Redis `efb:config:hidden_tools`

---

## ⚠️ Known Constraints & Design Decisions

- **AVWX free-tier keys** — the app rotates across up to 9 keys and falls back to local databases where possible. When all keys are exhausted, weather data is unavailable until midnight UTC reset.
- **iOS Safari canvas** — discards draws on `display:none` elements; wind rose and meteogram canvas components use a 50–80ms deferred redraw after tab switches.
- **`position:fixed` inside `display:none` parents** — formula modals are direct children of `<body>` to avoid this.
- **Service worker cache versioning** — `CACHE_VERSION` in `sw.js`, `APP_VERSION` in `index.html`, and the fallback `version` in `core.js` WHATS_NEW must stay in sync (updated manually).
- **Cloud restore on `online` event** — currently restores cloud settings on network reconnect. If local changes were made while offline, this may overwrite them. Mitigation: guard with time-since-last-load check before calling `cloudRestoreAll()`.

---

## 🚀 Releasing

1. Bump `APP_VERSION` and every `?v=` query string on the script/link tags in `public/index.html`, and `CACHE_VERSION` and the `APP_VER` constant in `public/sw.js` (plus both `package.json` files). The `?v=` strings and `APP_VER` must match `APP_VERSION`, otherwise the precache misses and stale files can be served.
2. Add an entry at the top of `public/releases.js`: `items` are what users see in the update popup and Version History; `notes` hold the technical details.
3. Leave `sha: null` on the new entry; the next release fills it in with the last commit of the previous version (`prev` is the previous release's `sha`).

---

## 📄 License

This project is private and proprietary. All rights reserved.

---

## 🙏 Acknowledgments

- **[AVWX](https://avwx.rest)** — Aviation weather data API
- **[Open-Meteo](https://open-meteo.com)** — Open-source NWP model data
- **[aviationweather.gov](https://aviationweather.gov)** — FAA/NOAA airport frequencies; SIGMET/AIRMET link-outs
- **[TWATC.net](https://twatc.net)** — Taiwan ATC live audio streams
- **[LiveATC.net](https://www.liveatc.net)** — Global ATC audio
- **[OurAirports](https://ourairports.com)** — Airport frequency CSV data
- **[Upstash](https://upstash.com)** — Serverless Redis
- **[Vercel](https://vercel.com)** — Hosting and serverless functions
- **[Windy](https://windy.com)** — Interactive weather map embed
- **[ADS-B Exchange](https://adsbexchange.com)** — Real-time aircraft traffic data
- **[Leaflet](https://leafletjs.com)** — Interactive maps
- **[CARTO](https://carto.com/basemaps/)** / © OpenStreetMap contributors — Map tiles
- **[UND](https://www.und.edu)** — E6B Trainer simulator
- **[e6bx.com](https://e6bx.com)** — METAR Decoder

---

<div align="center">
  
  **Built with ☁️ for pilots, by pilots**
  
  *Safe flights and clear skies!*
  
</div>
