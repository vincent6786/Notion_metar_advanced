# METAR GO

METAR GO is an aviation weather app for pilots and flight students. It shows METAR, TAF, MOS guidance, D-ATIS, NOTAMs and winds aloft for airports around the world, with a multi-airport dashboard, a map, a set of flight tools and a launch screen with a choice of aircraft. It runs in the browser and installs as a Progressive Web App on phones, tablets and computers.

Live app: https://metar-advanced.vercel.app

Not for navigation. For reference only: always check official sources and briefings before flight.

## Features

Weather

- METAR with decoded cards, flight category and a compact phone view
- METAR tab with wind, crosswind, visibility and ceiling as large figures and the raw report below them; Settings → Weather & units → METAR tab puts the raw report first. The GO / NO-GO banner above them is off until the user switches it on (Safety Alerts)
- TAF, with a Go / No-Go timeline and pre-flight briefing
- METAR and TAF side by side on an iPad on its side and on computers (from 1000 px, landscape)
- Find an airport by code or by part of its name, with recent, favourite and dashboard airports listed first
- MOS guidance for US airports: hourly flight-category strip for the next 25 hours, plus the next days
- Compare Sources: METAR, TAF, MOS and model side by side for the next 12 hours, with disagreements marked
- Winds aloft table (3,000 ft to FL390, next 24 hours) with a choice of forecast models, freezing level and icing marker
- 24H trend tab (wind, rain, storms, icing, pressure) built from past observations
- D-ATIS for US airports, voice ATIS frequency when there is no D-ATIS
- NOTAMs, SIGMET / AIRMET, and AWC quick links
- Weather cams and live AWOS links where available; webcams on the map from Windy and AviationWX (a feature in testing, switched on per user from the admin console)

Dashboard and map

- Dashboard as a list (one line per airport, the default on phones), as cards with a forecast on every card, or as a map; opens on launch
- Edit moves (drag or arrows), pins, groups and removes airports, with Undo; group the dashboard by country, continent or your own groups
- Map with a forecast slider, route briefing and a full-screen window on iPhone
- Map styles in ◫ Layers: Default, Satellite (Esri imagery, needs `ESRI_API_KEY`), FAA VFR sectional and FAA IFR low charts (FAA tile services, zoom 8 and closer, US only, not cached offline)
- Map layers from aviationweather.gov: SIGMET areas worldwide and US G-AIRMETs (they follow the forecast slider; tap an area for valid time, levels, movement, size and the dashboard airports inside, with overlapping areas listed together), and every METAR station in view as a dot in its flight-category colour. The map scrolls round the world either way, with pins, areas and the route following
- US TFR (FAA TFR site) and PIREP (aviationweather.gov) map layers with tap-for-details, also listed in the route briefing; advisory only
- Wind on the map: short streaks from the reports already loaded (dashboard airports and station dots), for a few seconds after the map opens or is moved; colour `--map-wind` per theme in styles.css, switch in ◫ Layers
- TAF track record: how this airport's TAF did over the last 24 hours (hour by hour, TAF vs METAR) and a 7-day summary
- Compare models in the 24H trend: Auto, GFS, ECMWF, ICON and JMA flight category hour by hour, an agreement row, and the model closest to the METAR
- Better / worse arrows on the METAR key numbers (against the METAR about 1 h before); the admin console can hide, show, add (PNG upload) and delete startup / runway aircraft for every user, saved to GitHub, with a reminder before the GitHub token expires
- Official warnings on the airport page: Hong Kong Observatory (no key), Taiwan CWA county warnings with full text (CWA_API_KEY) and US National Weather Service alerts at the airport (no key); a one-time pop-up for each new warning (Settings → Warning pop-ups turns it off)
- Settings → Times: every time on screen in UTC (Z), airport local (L, from the airport's time zone) or phone time; typed GO/NO-GO and route times follow it; shared briefings stay UTC
- Airport Info → Publications, Charts & Weather: FAA Chart Supplement / d-TPP / 5010 for US airports, the official AIP portal elsewhere, and the national weather service (aviationweather.gov for the US, checked landing pages for 11 other EVA Air countries)
- Likely runway on the METAR wind card (situational awareness): D-ATIS runways for US airports, else from the wind (an admin-set AIP preferred runway is kept up to 5 kt tailwind); calm wind → preferred runway, else the most used in the last 7 days; next-24 h strip from the TAF with a runway-change flag and a sentence that says how strongly the wind favours the other runway
- CLOCK tab with UTC and local time

Tools

- Unit converter, E6B calculator and E6B trainer
- Crosswind calculator, great-circle distance, density altitude
- METAR decoder, weather terms, METAR / TAF abbreviations
- Learn box on the Tools tab: PPL references and trainers, Instrument trainers (Holding, VOR / CDI) and DA40 3D in one place; in Settings → Look & feel → Tabs it can instead be its own LEARN tab
- Settings & Help in one place (5.61.0): the SETTINGS and HELP tabs are replaced by a ⚙ button at the end of the tab bar (bottom of the sidebar on wide screens). It opens a full-screen sheet on phones and a centred panel from 700px (Done, Esc or a backdrop click closes it) with a live search and four groups: Flying (Weather & units, Airports, Dashboard), Display (Look & feel, Tools & data), Account (Account & backup) and Help (User guide, What's new, Report a problem, About). Tapping a row pushes that page with a ‹ Settings & Help back link
- Compact Learn cards (5.62.0): small horizontal cards (icon, title, one-line subtitle) so the whole Learn grid fits on a phone or iPad screen without scrolling
- DA40 (Learn → Aircraft → DA40) has three pages. Systems (5.62.0): a grid grouped Airframe / Powerplant / Electrical & avionics / In flight; tapping a card opens the lab under one sticky row (back, a system menu, Numbers, full screen). Flight (5.70.0): one flight from the walk-around to the shutdown in 63 steps; each step opens the lab at the view that shows it, and the steps seen are kept on the device. Numbers (5.70.0): limits, normal steps, failure steps and memory items by system, with search and Test yourself; the same lists open beside a lab. Explore more (5.72.0), below each page and below an open lab, opens the classroom website (`#da40More` in `index.html`) for what the app does not have: 3D hangar, oral practice, maneuvers, cross-country
- How to add a DA40 system: 1) put the self-contained three.js page in `public/da40/` (any file name; the service worker's `/da40/` route is generic). 2) Add ONE entry to `DA40_PAGES` in `public/tools-extension.js`: `{ key, group, icon, short, name, file: '/da40/x.html', size, desc }`, with `group` one of `DA40_GROUPS`; `lab` if `numbers.js` uses another name for it, `tall` if it needs more than 620 px of height on a phone. Two entries may share one file with a query string (the cabin entry opens `cooling.html?cabin`). 3) Set `LAB_REV` in `public/sw.js` (the test "DA40 files" names the value) and bump the version. The card, the menu entry and the group heading appear on their own; an empty group stays hidden
- DA40 labs: how to bring a new version of the classroom over. The pages and `numbers.js` are made in the DA40 classroom project and copied here; change them there, not here
  1. Copy each page of the classroom's `public/systems/` to `public/da40/` under the app's name: DA40-180 → aircraft, DA40-Flight-Controls → flight-controls, DA40-Brakes → brakes, engine → engine, DA40-Starting → starting, DA40-Induction → induction, DA40-Fuel → fuel, DA40-Ignition → ignition, DA40-Oil → oil, DA40-Cooling → cooling, DA40-Engine-Lab → engine-lab, DA40-Propeller-Study → propeller (DA40-Propeller only forwards to it), DA40-Landing-Gear → landing-gear, DA40-Engine-Compartment → compartment, DA40-Electrical → electrical, DA40-G1000-Simulator → g1000-sim, DA40-Architecture → g1000-paths, DA40-Pitot-Static → pitot-static, DA40-Aerodynamics → aerodynamics, DA40-Navigation → navigation. DA40-Cabin is the same page as DA40-Cooling and is not copied
  2. In `cooling.html` replace `let cabin=false` with `let cabin=window.name==='da40-cabin'||new URLSearchParams(location.search).has('cabin')`. In `navigation.html` delete the sentence about the chain in the classroom toolbar; the app has no such button
  3. Every page: keep the last `<script>` of the present version ("METAR GO: tell the app that the lab is there …") and put it before the last `</body>` of the new one (the two G1000 pages have none: before `</html>`). The app shows the labs in a locked frame and can only send messages; these lines act on them. A page without them opens three seconds late and does not work offline
  4. Copy the classroom's `public/numbers.js` unchanged. It holds the numbers of every system and the flight; its comments explain the fields
  5. Correct `size` and `desc` in `DA40_PAGES`, set `LAB_REV` in `public/sw.js`, bump the version, run the tests. `LAB_REV` names the saved labs on the phones: they stay across app updates until it changes. "DA40 files" names what is missing: a page without a card, a wrong size, missing lines, the right `LAB_REV`, a flight step whose view does not exist
- Arrange your tabs (Settings → Look & feel → Tabs): hide or reorder ATC, CLOCK, MAP, TOOLS; METAR/TAF (or Dashboard/Weather) and INFO always stay. Admins can hide tabs for everyone in the Admin Console (Tools & tabs)
- DA40 3D study models (Learn → Aircraft → DA40): the aircraft with its controls and systems, aerodynamics, the Lycoming IO-360-M1A engine, the engine compartment, the MT constant-speed propeller with its governor, the induction, fuel and injection, ignition and oil systems, the flight controls, landing gear, wheel brakes, electrical and pitot-static systems, engine starting and an engine lab, engine cooling and exhaust, cabin heat and CO, instrument navigation on a G1000 PFD (the real VORs near Mather), a G1000 scenario trainer (scenario practice, not a full G1000) and G1000 signal paths, each a self-contained page in `public/da40/` shown in a sandboxed frame and saved for offline use after first open
- On iPad and desktop the tools show more cards per row, and tools with a picture put it beside the details
- US Airspace study guide: tap-through cross-section of classes A–G (entry, equipment, speed, chart symbols), animated VFR cloud-clearance pictures with a "can I fly here?" check, special-use areas, general rules with a cruising-altitude calculator, a quiz, and the original minimums cards
- Morse trainer and a training area tool
- Instrument trainers: Holding (entry quiz and calculator for direct, parallel and teardrop, right or left turns, wind correction, DME arc lead radial and turn points) and VOR / CDI (read the radial from the needle and TO/FROM flag, predict the CDI from a position, calculator, rules), each with a north-up picture
- My Resources box for your own links

Settings, themes and launch screen

- Settings sync between devices with a PIN backup code, or restore on a new phone using your access code
- Themes, including a Christmas theme with snow options and decorations (two different snowmen fight one round, topple over and melt, and are rebuilt, or keep fighting)
- Launch screen aircraft from EVA Air, China Airlines, STARLUX and ANA, plus a Special group for special aircraft from any airline, carrier or air force: one aircraft, shuffle your picks, shuffle your favorites, or surprise me
- Aircraft pickers with a search box, grouped by airline or by aircraft type (Airbus A350, Boeing 777 …), with a ★ on every aircraft to mark favorites; favorites are shared by the launch screen and the runway scene
- Runway scene along the bottom of the screen with landings and takeoffs at Calm, Busy or Rush (about every 30 s) pace, each aircraft once before any repeats (all aircraft, your picks or your favorites), plus an optional control tower and a windsock that shows the METAR wind
- Live weather effects from the loaded airport's METAR: rain, snow, thunderstorms, fog and strong wind. Off by default (Settings, Visuals, Live weather), with an 8-second preview of each. Rain and snow show on their own; wind streaks appear only in dry wind. Paused in the Christmas theme, off in Cockpit Night and with Reduce Motion
- Update popup and Version History inside the app
- Quota chip showing your own API usage

Access, admin and reports

- Access codes with per-user hourly limits, optional access gate
- Admin console (`public/admin.html`): one menu in four groups (People, Messages, In the app, System) that shows how each setting stands, with a search for settings, single switches and people. A phone shows the menu or a page, a wider screen both. A person's page has their last use, usage, own limit and data source, tools, themes and features in testing, and 🎛 App settings (theme, startup aircraft, favorites, runway scene, live weather, dashboard grouping, time zone and warning pop-ups, applied once on the user's next launch)
- Update pop-up: the admin decides if users are told about a new version (see Telling users about an update)
- Announcements bar and a maintenance page
- Report a problem from any airport card or ⚙ Settings & Help, and read the admin's replies under My reports; a toast with an Open button says when a new reply arrives
- Wishing pond: the admin starts a one-time suggestion survey for everyone or for chosen people; each user sees it once and can send a wish (paper-plane animation) or skip (coin-in-pond animation). The admin reads the wishes in the console and can reply to one person, which lands in that user's My reports. The owner can also give up to five access codes a wishes inbox inside the app
- Features in Testing: the admin sets each new feature (webcams, AviationWX) to Off, Testers or Everyone, and marks which codes are testers

## How it works

- Front end: static files in `public/`. No build step, vanilla JavaScript, no framework. It is a PWA: `public/sw.js` is the service worker (offline shell, caching, update flow) and `public/manifest.json` is the manifest.
- Back end: serverless functions in `api/`, deployed on Vercel.
- Storage: Upstash Redis (via `@upstash/redis`) for response caching, rate limits, cloud settings, access codes, reports and admin configuration.
  - When it refuses (the free plan stops at 500,000 commands a month until the first of the next month) or is down, people who are signed in still get weather: from the AWC, without the shared copies. Signing in on a new device, settings sync, reports and the admin page wait until it is back; settings changed meanwhile stay on the device and are sent then.
  - Admin → Database shows how many commands this month has used, the pace of the last days and the day the limit would be reached. It warns from 70 %, or as soon as the pace is too high. The app counts for itself, because Upstash tells that number only to its own console: every handler wraps its client in `dbCounted()` (`api/api-stats.js`), and about one command in 50, picked by chance, adds 50 to the hash `efb:db:<YYYY-MM>` (a field for each UTC day, kept 100 days). That is an estimate, right to about 1 % at 500,000. A new handler must wrap its client too, or its commands are missing from the count.
  - Upstash bills every command in a pipeline, but one `MGET` only once, however many keys it reads.
  - Admin → Event log reads the list `efb:api_events`: the last 200 events of the weather sources, about 35 kB, deleted 48 hours after the last one. `logApiEvent()` in `api/weather.js` writes it, two commands for an event. A new kind of event also needs a line in `EV_KINDS` (`public/admin.html`) that says whether it is a problem and what it means; without one it shows up as "Something new" under Problems.
- External data sources, as used in `api/`:
  - AVWX (avwx.rest): METAR, TAF, NOTAM and station data, with several API keys rotated and a daily limit
  - aviationweather.gov (AWC): METAR / TAF for users set to the AWC data source, and past observations for the 24H trend. It allows 100 requests a minute and blocks whoever sends more, so all users together stay below: reports, airport data and map layers share `AWC_MINUTE_LIMIT` (80), the trend chart and the magnetic variation have 15 of their own. Every new AWC call must ask `awcBudgetOk()` first (`api/weather.js`)
  - The two step in for each other. The AWC refuses (429, 403): a server leaves it alone for 5 minutes; it does not answer or has a fault: no reports for 1 minute (map layers have no other source and may still ask); AVWX brings METAR, TAF and airport data meanwhile. AVWX has no key left for the day or does not answer: the AWC does
  - Iowa Environmental Mesonet (Iowa State University): MOS guidance (LAMP and NBM)
  - NOAA LAMP bulletin (tgftp.nws.noaa.gov): backup for MOS when IEM is unavailable
  - datis.clowd.io and atis.info: D-ATIS
  - awos.live: probed to see whether an airport has an AWOS Live page
  - CARTO: map tiles, with the tile key served only through the API
  - Windy Webcams API (key) and AviationWX (no key; about 50 requests a minute per IP when anonymous, and the credit "Weather data from AviationWX.org" must be shown): webcams on the map
  - Hong Kong Observatory, Taiwan CWA and the US National Weather Service: official warnings
  - GitHub API: commits launch aircraft added or deleted from the admin console
- The phone also loads some things directly: Leaflet from cdnjs, Esri satellite / dark-gray tiles (keyed, when `ESRI_API_KEY` is set), Open-Meteo forecast models, AeroSearch data from published Google Sheets, and embedded sites such as Windy, AWOS Live and the UND E6B.

A fuller write-up of the build (every endpoint with its limits, all Redis keys and how long they last, outside services, the service-worker update flow, release steps and a troubleshooting table) is in the "How METAR GO is built" doc: https://claude.ai/artifact/6xnkiuB9qo4Av7zcr3rbHq (private to its owner unless shared).

## API endpoints

All paths are under `/api/`. Weather routes check the access code (when the gate is on) and apply per-user and per-IP hourly limits.

| Path | What it does |
|---|---|
| `/api/weather` | Main weather proxy: METAR, TAF, NOTAM, station, nearby, search and batch METAR, with caching and key rotation. `type=hazards` (SIGMETs + G-AIRMETs) and `type=metar_area` (stations in 4°×4° tiles) come from aviationweather.gov for the dashboard map, shared 5-minute cache. `type=pireps` (US pilot reports, shared 5-minute cache) and `type=tfrs` (US TFRs from tfr.faa.gov, shared 10-minute cache) feed the two extra map layers. `type=dash&station=A,B&taf=A&info=B` answers METAR, TAF and airport data of up to 40 airports in one go (used with the feature `fastload`), with one request per kind to the AWC. `type=taf_history` returns the past 7 days of TAFs and METARs for one airport (AWC, shared cache, filled in over a few requests) |
| `/api/mos` | MOS guidance for US airports, with a NOAA LAMP backup |
| `/api/atis` | D-ATIS proxy for US airports |
| `/api/obs-history` | Past METAR observations (about 7 hours) for the 24H trend chart; `?span=7d` returns 7 days of winds only (cached 6 h) for the most-used runway; `?warnings=1` returns the official warnings in force (Hong Kong Observatory, Taiwan CWA with full text, US NWS alerts by `lat`/`lon`; cached 5 min) |
| `/api/awos-live` | Checks whether a US airport has an AWOS Live page |
| `/api/map-config` | Returns the map tile URL (key kept server-side). `?type=webcams&lat&lon&r` lists webcams near a point from Windy (cached 8 min) and AviationWX (cached 5 min), each only when that feature is on for the user |
| `/api/settings` | Cloud settings sync by PIN or linked access code |
| `/api/access` | Access code validation, user config, problem reports and admin actions (codes, announcements, maintenance, per-user settings presets, hidden aircraft, aircraft add / delete on GitHub, preferred runways, named admins with permissions, features in testing, the release window of the startup films with `film_window` and `set_film_window`, the update pop-up with `set_news`), and the wishing pond: `wish_answer` and `wish_inbox` for users, `wish_start`, `wish_stop`, `wish_state`, `wish_reply` for admins with the control permission, and the owner-only `set_wish_inbox` |
| `/api/api-stats` | Admin usage statistics |
| `/api/my-usage` | The caller's own usage for the day and hour, plus limits |
| `/api/status` | Maintenance status, and the passcode check for the maintenance bypass |
| `/api/check-frame` | Checks whether a URL can be embedded in an iframe (private addresses are rejected) |

## Configuration

Set these in the Vercel project settings (Settings, Environment Variables). Names only are listed here.

| Variable | Purpose |
|---|---|
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Upstash Redis connection |
| `AVWX_KEY_1` to `AVWX_KEY_9` | AVWX API keys, rotated by the weather API |
| `AVWX_DAILY_LIMIT` | Daily call limit per AVWX key |
| `DB_MONTHLY_LIMIT` | Optional. Database commands a month that admin → Database measures against (default 500000, Upstash's free plan) |
| `DB_COUNT_EVERY` | Optional. One database command in this many is counted (default 50; 0 = do not count) |
| `ACCESS_GATE_ENABLED` | Set to `true` to require a valid access code |
| `ACCESS_HOURLY_LIMIT` | Hourly request limit per access code |
| `IP_HOURLY_LIMIT` | Hourly request limit per IP address |
| `AWC_MINUTE_LIMIT` | Requests a minute to aviationweather.gov for all users together (default 80). Another 15 are kept for the trend chart and the magnetic variation, so keep it at 85 or less: the AWC blocks above 100 |
| `PIN_HOURLY_LIMIT` | Hourly limit for settings requests on a PIN with no data yet |
| `PIN_SYNC_HOURLY_LIMIT` | Hourly limit for settings requests on a PIN that already has data |
| `VALIDATE_HOURLY_LIMIT` | Hourly limit for access code validation attempts |
| `ACCESS_MISS_HOURLY_LIMIT` | Hourly limit per IP for wrong access codes sent to data endpoints (default 60); over it they return 429 with `access: "invalid"` |
| `ALLOWED_ORIGIN` | Restricts CORS to this origin (open to all if unset) |
| `API_ADMIN_PASSWORD` | Owner password for the admin console and admin API actions (log in with the name left blank). The owner can add named admins with their own password and permissions in 🔑 Admins (stored as scrypt hashes in Redis `efb:admins`) |
| `ADMIN_PASSCODE` | Passcode used on the maintenance page |
| `MAINTENANCE_MODE` | Set to `true` to turn maintenance mode on |
| `MAINTENANCE_BYPASS_KEY` | Value of the bypass cookie granted after a correct passcode |
| `CARTO_TILE_KEY` | CARTO map tile key |
| `ESRI_API_KEY` | ArcGIS Location Platform API key (public application, Basemaps privilege, referrer-restricted to the site; expires after at most a year) for the Satellite map style (World Imagery tiles) and the dark-gray base map when CARTO is unavailable; unset = Satellite shows "not set up"; `/api/map-config` reports `esriStatus` ok, missing or malformed. Free allowance 2 million basemap tiles a month, then charged |
| `WINDY_WEBCAMS_KEY` | Windy Webcams API v3 key for webcams on the map; unset = Windy webcams off (AviationWX needs no key) |
| `CWA_API_KEY` | Taiwan Central Weather Administration open-data key (opendata.cwa.gov.tw → API授權碼) for official warnings at Taiwan airports; unset = off |
| `AIRCRAFT_GITHUB_TOKEN` | Fine-grained GitHub token (this repository, Contents read and write) for adding / deleting aircraft from the admin console; unset = uploads off. The admin console warns 14 days before it expires |
| `AIRCRAFT_GITHUB_BRANCH` / `AIRCRAFT_GITHUB_REPO` | Optional: branch (default `main`) and repository for those commits |
| `VERCEL_ENV` | Set by Vercel itself (production, preview, development) |

Secrets live only in Vercel environment variables; never commit keys to this repo.

## Development

Requirements: Node 22.

```
npm install
npm run check        # syntax check of JS and JSON files
npm test             # API handler tests (mock requests, in-memory Redis stand-in, no network)
npm run test:smoke   # Playwright browser smoke test (serves public/ locally, API faked)
```

`npm run test:smoke` needs Playwright and a browser installed. It runs the two halves of the file side by side and prints them one after the other (`SMOKE_PART=1/2` is one half; `node --test tests/smoke.test.cjs` runs everything in a row). Set `SMOKE_BROWSER=webkit` to run it in WebKit with an iPad viewport; the default is Chromium.

Continuous integration (`.github/workflows/ci.yml`, workflow name "checks") runs on every push and pull request. It runs on Node 22 for both Chromium and WebKit: syntax check, API handler tests, then the browser smoke test. A red check means do not merge.

Branch flow:

1. Work on a dev branch.
2. Wait for CI to be green.
3. Merge to `main`.
4. Vercel deploys `main` to production. Other branches get preview deploys.

Versioning is 5.x.y: a new minor (x) is a new capability, a patch (y) is a fix. To release a version, update all of these together:

- `public/index.html`: `window.APP_VERSION` and every `?v=` query string
- `public/sw.js`: `APP_VER` and `CACHE_VERSION`
- `public/core.js`: the fallback version string
- `package.json` and `api/package.json`: `version`
- `public/releases.js`: add a release entry at the top of `window.RELEASES` (and a `RELEASE_GROUPS` entry when a new minor starts)

### Telling users about an update

Admin → Update pop-up decides whether users hear about a new version. It counts for the What's New window and for the blue "Update available" bar.

- Off (the state until an admin changes it): no window and no bar. People have the new version the next time they open the app.
- Next update: nothing for the version that is live now. From the next one on, everybody sees once what is new.
- On now: the live version and every later one. Whoever has not seen it yet gets the window once, at their next start.

The setting is stored as `news: { from: "5.71.0" }` (or nothing) in the Redis key `efb:config:features` and reaches the app with `get_config`. `newsAllowed()` in `core.js` and `_announceUpdate()` in `index.html` ask for it before they show anything; without an answer they stay quiet. A version that came quietly is not marked as seen, so it can still be announced later. Versions up to 5.69.2 cannot ask: `sw.js` keeps the update quiet for them. The list of all versions under Settings & Help → Version History is always there.

## Repository layout

```
api/                  Vercel serverless functions (one file per endpoint)
public/               The static app, served as-is
  index.html          App shell and markup
  app.js, core.js     Main application code
  init.js             Pre-selects the dashboard tab at startup (launch screen lives in app.js)
  tools-extension.js  Flight tools
  startfilm.js        Startup films and their setting (in testing; loaded only for users who have the feature)
  startfilm/          Pictures and fonts of the startup films
  spellbound/         Theme Spellbound with its own film (in testing; loaded only for users who have the feature and picked the theme)
  sw.js               Service worker
  manifest.json       PWA manifest
  releases.js         Release notes and version history
  styles.css          Styles
  airport-db.js, metar-db.js   Airport and reference data
  airportfrequencies.js   Radio frequencies and the telephone numbers of ATIS / AWOS / ASOS (US: FAA, Taiwan: CAA eAIP, others: OurAirports; its header names the editions)
  admin.html          Admin console
  maintenance.html    Maintenance page
  aircraft/           Startup aircraft images and list (see below)
tests/                API tests, smoke test, fake Redis, fixtures
.github/workflows/    CI workflow
vercel.json           Route rewrites
package.json          Scripts and dependencies
app-icon.png, diamond.png   Icon images at the repo root
```

## Startup films (in testing)

Five films can play in place of the launch screen: Your badge, First light, Short final, Spool-up and From orbit. The feature is `startfilms` in Admin → Startup films and starts on Testers. A tester gets it with a tick on their page in Admin → Access codes. Each user picks a film in Settings → Look & feel → Startup film. An admin can pick one for a user in Admin → Access codes → 🎛 Settings.

- The first start after the tick only saves the files (about 0.5 MB). The film plays from the next start, offline too.
- `index.html` (top of `#launchScreen`) decides at launch, `startfilm.js` draws, and `dismissSplash()` in `app.js` tells the film when the app is ready. The film never delays the status and access checks.
- If a film has not started after 1.8 seconds, or cannot run, the normal launch screen shows.
- To release the films to all users, in Admin → Startup films: write the headline and text of the release window, look at it with "See it in the app" (same browser, nothing is saved), switch the window on, and set the films to Everyone. Every user is then asked once, after the app has opened as usual, to pick a film or keep the original start screen. While the films are on Testers, only testers see the window. Each time the window is switched on, everybody is asked once more. Without the window, or until a user picks a film, the original start screen stays.
- Short final and From orbit use only what the phone has already saved: the home airport's runways, position and last report, and the airports on the dashboard. The runway in Short final and the clouds in From orbit are decoration, not advice or weather.
- When a file in `public/startfilm/` changes, give it a new name and update `FILES` in `startfilm.js`, so that phones fetch only that file.
- In the shaders, read pictures with `textureLod()` only. Inside an `if`, the sharpness `texture()` picks is undefined along the edge, and some graphics chips draw thin lines there.
- In the shaders, `pow()` of a negative number is undefined: use `sq()`, or `max(…, 0.)` inside `pow()`. One such pixel shows as a black dot with a glow on some graphics chips.
- A new film needs an entry in `FILMS` (`startfilm.js`), the list in `index.html` (top of `#launchScreen`), a picture in the tile image, `PRESET_RULES` in `api/access.js` and `PS_FILMS` in `admin.html`. A test checks that the lists match.
- The coastlines in `earth.webp` come from Natural Earth (public domain), the airport positions in `airports.bin` from airportsdata (MIT, see `public/startfilm/DATA-LICENSE.txt`). Land colours and clouds are invented.

## Faster loading (in testing)

The feature is `fastload` in Admin → Features in testing, on Testers with nobody ticked. It works from the second start after the tick.

- A script at the top of `index.html` asks for what the start is going to need before the big scripts are read (`window.__fast`). `fastOn()` in `app.js` says whether the feature is on.
- The dashboard asks for all its airports with one `type=dash` request instead of three requests per airport. The METAR is drawn before the TAF is there.
- The login is not part of it: nothing is shown before the access code was checked.
- To give it to all users, set it to Everyone in Admin → Features in testing.

## Spellbound (in testing)

A theme of a world of our own: parchment by day, midnight paper by night, wax seals, an hour candle for the TAF, a vaulted hall behind the app that shows the sky of the last METAR, and one more startup film. Nothing in it comes from a book or film: no names, crests, music or lettering; keep it that way. The feature is `spellbound` in Admin → Features in testing, on Testers with nobody ticked. A tester picks it in Settings → Look & feel → App Theme.

- `look.css` is the look of every screen, `spell.js` everything that moves (its head lists the parts), `hall.js` the hall and the film (WebGL 2), `hall-data.js` the model with its baked light. `spellTell('metar')` in `app.js` tells the theme what happened. The theme only reads the app's data and never changes a figure or a word; a test compares every text with the usual look.
- The theme keeps `theme-daylight` or `theme-graphite` on the body underneath, so a new screen without a rule in `look.css` still reads well. Check a new screen in both papers all the same.
- A device keeps 1.4 MB, or up to 2.8 MB with the still pictures of the hall. These files stay through app updates. After changing a picture, a font or `hall-data.js`, run the test `Spellbound files`: it names the new value for `SPELL_REV` in `sw.js` and `REV` in `spell.js`.
- A device that is too slow for the living hall gets a still picture. The hall draws one small picture before it shows anything, measures while it runs, and after two slow starts stays with the still picture (`efb_spell_slow`). Settings → Look & feel → 🪄 Spellbound options lets a user try again.
- With Reduce Motion nothing moves. The hall behind the app rests after 45 seconds without a touch.
- To give it to all users, set it to Everyone in Admin → Features in testing. Nobody gets the theme without picking it.

## Adding aircraft

Startup aircraft live in `public/aircraft/`, in one folder per airline (`eva-air/`, `china-airlines/`, `starlux/`, `ana/`) plus `special/` for special aircraft from any airline, carrier or air force; see [public/aircraft/README.md](public/aircraft/README.md) for the file layout and how to add one. Add a line to `public/aircraft/list.js` and the new aircraft appears in both pickers and the runway scene, in the right airline and type group. Use the optional `family` and `maker` fields to choose its type and manufacturer groups yourself. The pickers group by airline, type or maker.
