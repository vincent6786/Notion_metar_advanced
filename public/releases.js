// METAR GO release history — newest first. Generated from git history
// (scripts in the session scratchpad); add one entry at the top for each release.
// items = what users see in the update popup (an item with feature: 'id' only if they have that feature in testing); notes = technical change log;
// sha/prev = commits for the GitHub compare link; stats = git diff --shortstat.
// title = short plain-English name shown in Version History (no version number).
// RELEASE_GROUPS (bottom) = one name + highlights per minor version (5.10, 5.9 …); add one when a new minor starts.
window.RELEASES = [
{
 "v": "5.73.0",
 "title": "Call ATIS and AWOS",
 "date": "2027-01-02",
 "sha": null,
 "prev": "b5548c8",
 "summary": "v5.73.0: official frequencies for the US and Taiwan, ATIS / AWOS / ASOS telephone numbers, and the wind on the map in every theme",
 "commits": 5,
 "items": [
  {
   "icon": "📞",
   "title": "Call ATIS or AWOS",
   "desc": "Info tab, US airports: tap a number to hear the current ATIS, AWOS or ASOS. 2,494 airports have one."
  },
  {
   "icon": "📻",
   "title": "Official frequencies",
   "desc": "US airports now come from the FAA, Taiwan from the CAA, with the tower's hours and the date of the list. Many old entries were wrong."
  },
  {
   "icon": "💨",
   "title": "Wind on the map",
   "desc": "Dashboard → Map: for a few seconds you see the wind of each report drift past its airport. Switch: ◫ Layers."
  }
 ],
 "notes": [
  "public/airportfrequencies.js is new: FREQ_FAA (FAA NASR 28-day subscription of 24 Dec 2026: 2,987 airports and weather stations, 2,494 with a telephone number), FREQ_TW (Taiwan CAA eAIP, AIRAC AIP AMDT 06/26: 18 airports) and the other 6,042 airports as before from OurAirports. Its header says what an entry means and which FAA tables it comes from.",
  "Checked: every US frequency against the FAA's raw table, and against the text of all nine volumes of the printed Chart Supplement of the same edition (the same: 2,607 of 2,608 CTAF, 2,128 of 2,128 weather, 546 of 549 ATIS, 688 of 691 tower and 665 of 666 ground frequencies; what differs is mostly a clearance through a center). The book also has 15 ATIS and weather telephone numbers at 11 airports that the FAA's tables leave out, KSFO and KLGB among them; they are in the list, and where the two disagree (KSCK, KMSP) both are shown. Three numbers stand at two airports in both of the FAA's lists (K01M and KCVN, KJWY and KLNC, K2LS and KGAO): the card names the other airport. Of the 2,282 US airports in the old list, 1,356 were right, 453 showed a frequency that the FAA does not list, and 852 lacked at least one.",
  "Five airports have a new FAA code (KFTG → KCFO, KGBN → KGXF, KHTO → KJPX, KPBI → KDJT, KXFL → KFIN). Both codes show the same frequencies.",
  "core.js renderInfoFrequencies: readable names, rows for approach, departure, center and flight service, the tower's name and hours, the source with its date (amber after 8 weeks). It is used as well when the airport's own data cannot be loaded.",
  "The telephone section was empty for every airport, because its numbers were expected from a source that never sent any. It is above the frequencies now and is shown for US airports only. The Help spoke of built-in numbers for Taiwan, which did not exist.",
  "app.js mapWinds() and _mapWindPlay(): five streaks at each dashboard airport and two small ones at every station shown as a dot, drawn from the reports that are on the device already, so there is no extra request. They play for 7 s when the map opens and for 4.5 s after it was moved, got new reports, or is back at NOW. None for calm, variable or missing wind, for reports older than 3 hours, over the FAA charts, with the forecast slider or a route, or with Reduce Motion. The colour is --map-wind of each theme (styles.css); white with a dark edge over satellite pictures. Switch: efb_map_wind, on by default, synced."
 ],
 "stats": null
},
{
 "v": "5.72.0",
 "title": "DA40 labs up to date",
 "date": "2027-01-01",
 "sha": "b5548c8",
 "prev": "00be725",
 "summary": "v5.72.0: DA40: all labs corrected and extended, two new ones, and a link to the DA40 Systems Lab",
 "commits": 11,
 "items": [
  {
   "icon": "🛩️",
   "title": "All DA40 labs updated",
   "desc": "Corrected from the manuals and photos of the aircraft. Now shown as well: the voltage regulator, the flap motor, the fuel pumps and vents, oil faults, the SlickSTART booster and the air ducts of the cabin."
  },
  {
   "icon": "🛬",
   "title": "Two new DA40 labs",
   "desc": "Landing gear, and the engine bay with the cowling off. Propeller and governor are one lab now."
  },
  {
   "icon": "📋",
   "title": "DA40 flight and numbers",
   "desc": "The walk-around has two new steps: the lights and the antennas. There are more numbers and failures, too."
  },
  {
   "icon": "🌐",
   "title": "Explore more",
   "desc": "Learn → DA40: a link to the DA40 Systems Lab, with a 3D hangar, oral practice, maneuvers and a cross-country chart."
  }
 ],
 "notes": [
  "public/da40: 20 pages from the classroom commit 4776095 (the last ones were of 26 December). landing-gear.html and compartment.html are new; propeller.html is the classroom's Propeller & governor, and governor.html is gone. numbers.js is the classroom's file, unchanged: 9 phases, 63 steps.",
  "DA40_PAGES: 21 cards. A flight step may name its own document (numbers.js: [document, page]); the source line under the step shows it.",
  "index.html #da40More: one link to the classroom website, below the three DA40 pages and below an open lab. It opens in the browser, needs a connection and sends no referrer.",
  "The steps seen are kept by their number. The walk-around has a new third and a new eighth step, so check marks made there before may stand at a neighbouring step. Start over clears them.",
  "Upright on a phone Electrical gets at least 840 px and Engine lab 740 px of height; with less, the zoom buttons covered the model. The cards of the systems grid are 48 px high there (52 before), so that 21 still fit one screen.",
  "Fix: on a slow device the welcome page of a first start could stay 8 px too high, because it waited for the end of the tabs' slide-in, which a slow browser may never report.",
  "Admin → Database (new): commands used this month, the pace, and the day the limit would be reached; a warning on every page from 70 %, or as soon as they will not last. dbCounted() in api-stats.js wraps the Redis client of every handler. The list of people and the API statistics read everything with one MGET each: 3 commands instead of 143 with 20 people.",
  "Admin → event log: it always said \"No anomalies recorded\", because api-stats.js parsed entries that the Redis client had already parsed. It now lists what weather.js noted in the last 48 h.",
  "Tests only: two of them failed from 31 December to 14 January because of the New Year look and its note, and the wind rose test gave a slow runner half a second for a redraw.",
  "LAB_REV is new, so a device loads each saved lab once more when it is opened."
 ],
 "stats": "46 files changed, 13646 insertions(+), 10363 deletions(-)"
},
{
 "v": "5.71.0",
 "title": "Your last report stays",
 "date": "2026-12-27",
 "sha": "00be725",
 "prev": "b8529e2",
 "summary": "v5.71.0: saved reports stay without a connection; GO only when everything is known; two features in testing",
 "commits": 24,
 "items": [
  {
   "icon": "📡",
   "title": "Your last report stays",
   "desc": "Without a connection the last METAR and TAF stay on the screen, with their age."
  },
  {
   "icon": "🚦",
   "title": "GO only when all is known",
   "desc": "If a value is not reported, or the report is over 2 hours old, GO / NO-GO says MARGINAL. A METAR without cloud data is no longer called clear."
  },
  {
   "icon": "🛠️",
   "title": "Small corrections",
   "desc": "TAF groups, the nearby airport window and the map in Light mode."
  },
  {
   "icon": "⚡",
   "title": "Faster start",
   "desc": "The dashboard comes in one go, and the METAR no longer waits for the TAF.",
   "feature": "fastload"
  },
  {
   "icon": "🪄",
   "title": "Spellbound",
   "desc": "Settings → Look & feel → App Theme: paper, wax seals and an hour candle, a hall with the sky of your METAR, and an opening film of its own.",
   "feature": "spellbound"
  }
 ],
 "notes": [
  "Fix: a forced load (the refresh button, a start or a return after more than an hour, the dashboard's button) deleted the saved METAR and TAF before asking for new ones, so without a connection nothing was left. core.js askAnew() only stops them from counting as fresh now (_sfAnew: key → since when a newer answer is wanted); a 404 removes the saved copy. Everything else, an ATIS for example, is still deleted first. When the service worker has no copy of a report (after every app update) it answers 503 itself; that now counts as no connection and the saved report is shown. It keeps no bundles (metar_batch, dash) any more.",
  "The dashboard says No connection or No new reports came instead of refreshed, and keeps the old time stamp, when nothing new arrived.",
  "app.js metarSky() and metarGaps(): one rule for the bar, the tool, the minimums card and the route. What a report leaves out (visibility, ceiling, ceiling height, wind) or an age of over 2 hours gives MARGINAL and is named. A missing wind used to count as calm and a missing cloud group as no ceiling, and both gave GO.",
  "A METAR without a cloud group (a sensor that is out) reads Not reported everywhere: figures, decoded view, comparison, trend, briefing, print, dashboard card, TAF check. A height in BKN/// is unknown instead of 0 ft. The VV height of a forecast from the AWC was read 100 times too high (VV002 as 20,000 ft).",
  "loadData: an answer that comes after another airport was opened is dropped; on a slow connection it could appear under the new airport's name. The TAF of the airport before goes at once.",
  "api/weather.js awcTafToAvwx: every group keeps its own words, INTER stays INTER, CAVOK, NSC, SKC, CLR and NCD end the ceiling of the group before, and TEMPO and INTER start from the period they lie in. In the TAF view EXPIRED counts from the end of the whole forecast, and PROB30 TEMPO is one group.",
  "The nearby airport window and the key figures convert m/s; the window shows gusts and only a real ceiling. Its heading can be read in Light mode, so can map pop-ups, the times of the forecast slider, the route verdicts, wind speeds in the trend chart, two hints and the welcome page of a first start. On a wide screen that page stands beside the tabs; it began half-way down the screen. Frames whose style a script has touched (the back button of the tools) are light in Light mode, too.",
  "A swipe from the dashboard to Weather no longer brings in an empty page. The help said that the app refreshes every 5 minutes while it is open; it does so only when it is opened, or reopened after 15 minutes.",
  "api/weather.js: when the database refuses every command (the free plan stops at 500,000 a month until the first of the next) or is down, reports come from the AWC, which needs no key; until now everybody was moved to AVWX. Each server then counts its own AWC calls.",
  "Admin: a person's settings window that was opened in the moment another one closed could stay empty.",
  "Features in testing gains two entries, both on Testers with nobody ticked. An item with a feature is now left out of the Version History, too, for people who do not have it.",
  "fastload: a script at the top of index.html asks for what the start needs before the big scripts are read. type=dash in api/weather.js brings METAR, TAF and airport data of up to 40 airports in one answer, with one request per kind to the AWC. The METAR is drawn before the TAF is there. The settings backup no longer puts an older minimums profile back. The login is unchanged: nothing is shown before the access code was checked.",
  "The second entry is a theme in public/spellbound/ (look.css, spell.js, hall.js, pictures, fonts under the OFL). Only its testers load it. The pictures have a cache of their own (metar-go-spell- and SPELL_REV) that survives app updates; the test Spellbound files names the new value. A test compares every word and figure with the usual look. The dark paper uses the Light mode lists of styles.css as well (body:is(.theme-daylight, .spell-moon)); the test Spellbound surfaces walks through clock, forecast and tools as from the Home Screen."
 ],
 "stats": null
},
{
 "v": "5.70.0",
 "title": "One DA40 flight, step by step",
 "date": "2026-12-26",
 "sha": "b8529e2",
 "prev": "72c28dc",
 "summary": "v5.70.0: DA40: one flight step by step, numbers and checks, all labs updated",
 "commits": 9,
 "items": [
  {
   "icon": "🛫",
   "title": "One DA40 flight, step by step",
   "desc": "Learn → DA40 → Flight: 61 steps from the walk-around to the shutdown. Each one shows what happens inside the aircraft."
  },
  {
   "icon": "📋",
   "title": "DA40 numbers and checks",
   "desc": "Speeds, limits, normal steps, failures and memory items, with search and Test yourself."
  },
  {
   "icon": "🛩️",
   "title": "All DA40 labs updated",
   "desc": "Corrected and extended, with a new lab for the constant-speed propeller."
  },
  {
   "icon": "📡",
   "title": "DA40 labs offline",
   "desc": "A lab you have opened once now works without a connection."
  }
 ],
 "notes": [
  "public/da40: the 19 pages come from the current classroom version. governor.html is the former propeller.html (governor, hub, blade root); propeller.html is the new lab. New groups: Airframe, Powerplant, Electrical & avionics, In flight.",
  "numbers.js: limits, checks and failures by system, and the flight (9 phases, 61 steps). Loaded with import() the first time the DA40 tool opens, and saved with the app shell, so both pages work offline. Every source is marked [UNVERIFIED — check page].",
  "DA40 has three pages now: Systems, Flight, Numbers. An open lab shows its numbers beside it (over it on a phone); a flight step stands left of the lab (above it on a phone). A screen reader hears the open step, and the keyboard stays on Next.",
  "Every page ends with a few lines for the app: say that the lab is there, open another view without a reload, and stop the guided tour at the view of a flight step. README, DA40 labs, says how to bring a new version over.",
  "Fix: a lab opened inside the app was never saved for offline use, because browsers keep the service worker away from a locked frame. The app now fetches the page itself and hands it to the frame from memory. If a browser shows nothing within three seconds, the frame gets the address as before.",
  "sw.js: the saved labs have a cache of their own (metar-go-da40- and LAB_REV). It survives app updates and is replaced only when a lab has changed; the test DA40 files names the new value. Each window loads one lab at a time, so tapping on through the flight never waits for labs that were skipped. Without a connection, a lab that is not saved says so and offers Try again.",
  "No page needs allow-same-origin any more, so all labs run without access to the app (5.63.6 had an exception for the two G1000 pages).",
  "On a phone held upright a lab is at least 620 px high (Electrical 760 px); below that the labs squeeze their model. The row above a lab follows the look (light, night).",
  "Steps seen are kept in localStorage efb_da40_flight, on this device only; efb_da40_sheet remembers whether the numbers were open on a wide screen.",
  "Admin → Update pop-up: users hear about a new version only if the admin wants them to. Off until it is changed, then no What's New window and no blue bar; or from the next update on, or for the live version at once. Stored as news { from } beside the feature modes, set with set_news. A version that came quietly can still be announced later. The console asks /sw.js for the live version, before every change again: the service worker may answer /index.html with an older copy. Apps up to 5.69.2 cannot ask, so sw.js keeps this update quiet for them.",
  "Admin console: one menu in four groups instead of nine tabs. Every entry shows how things stand, a search finds settings, single switches and people, and the browser's back closes what is on top before it leaves the page. A person's page fits on one screen; usage, tools, themes and features in testing open when they are needed.",
  "Fix: when the admin console could not read the settings, hidden tools, themes, aircraft and preferred runways looked as if none were set, and the next change saved over the real list. It says now that it could not load, and saves nothing."
 ],
 "stats": null
},
{
 "v": "5.69.2",
 "title": "No keyboard at startup",
 "date": "2026-12-25",
 "sha": "72c28dc",
 "prev": "e22223d",
 "summary": "v5.69.2: no keyboard over the start screen, no reload while typing",
 "commits": 1,
 "items": [
  {
   "icon": "🛫",
   "title": "No keyboard at startup",
   "desc": "The keyboard no longer opens over the start screen."
  },
  {
   "icon": "⌨️",
   "title": "No interruption while you type",
   "desc": "The app no longer restarts when you start typing just as settings arrive from another device."
  }
 ],
 "notes": [
  "core.js: syncDoReload() asked syncCanReload() before its 1.2 s wait only. A tap on the search field in that time was followed by the reload: the text was lost and the start screen played again. It now asks again when the time is up and otherwise keeps the reload for later (syncDeferReload, every 30 s).",
  "index.html: while #launchScreen covers the app, no field behind it takes the focus (the access code field is left alone).",
  "core.js: showAccessGate() selects the code field when the start screen is gone, not 0.3 s after the access screen is asked for; a startup film was still playing then. How codes are checked and saved is unchanged."
 ],
 "stats": null
},
{
 "v": "5.69.1",
 "title": "Tidier dashboard",
 "date": "2026-12-25",
 "sha": "e22223d",
 "prev": "c4ac9f8",
 "summary": "v5.69.1: tidier dashboard",
 "commits": 1,
 "items": [
  {
   "icon": "📐",
   "title": "Tidier dashboard",
   "desc": "The buttons above your airports share one row, so the list starts higher up."
  }
 ],
 "notes": [
  "Dashboard: List / Cards / Map moved from #mapCtlRow to .dash-toolbar, beside Refresh, + and Edit. The airport count and update time moved into #mapCtlRow, on one line with GFA and Cams. On a phone the first airport starts 32 px higher.",
  "The boxes are drawn 36 px high (.dash-tb::before) and every control keeps a 44 px touch area. A test checks that no control covers part of another.",
  "The bar of the map window is unchanged: it hides the count, as it hid the switch before."
 ],
 "stats": null
},
{
 "v": "5.69.0",
 "title": "Finishing touches on the startup films",
 "date": "2026-12-25",
 "sha": "c4ac9f8",
 "prev": "313c813",
 "summary": "v5.69.0: finishing touches on the startup films",
 "commits": 1,
 "items": [
  {
   "icon": "🔢",
   "title": "Version on every film",
   "desc": "Each startup film shows the app version.",
   "feature": "startfilms"
  },
  {
   "icon": "🌅",
   "title": "Cleaner First light",
   "desc": "No more faint lines around the aircraft on iPad.",
   "feature": "startfilms"
  }
 ],
 "notes": [
  "startfilm.js: version() draws the app version on every film, bottom centre and inside the safe area, top right on a phone held sideways. ver(E) lets a film ask for dark letters on white cloud, or for a shade behind the letters. Letter by letter, because not every browser knows letter spacing on a canvas.",
  "First light on iPad: the shader read the aircraft picture with automatic sharpness inside an if. At the edge of that area the level is undefined; Apple graphics chips took the smallest copy of the picture there, which showed as thin dark dashes. The level is now computed once (textureLod), and a test allows nothing else in the shaders.",
  "Release window for the films: Admin → Tools → Startup films (on or off, headline, text, See it in the app). api/access.js: film_window and set_film_window (permission Tools & aircraft visibility), stored as film_window in efb:config:features. While it is on, get_config returns { id, title, text } to the users who have the films. Switching it on gives it a new id, and efb_film_asked (synced) keeps the id a user has answered.",
  "The window comes after the app has opened and no other window is open; What's New leads on to it. Not on a first visit, not in Cockpit Night (which plays no films), and not in a browser without WebGL 2. The preview from the admin page saves nothing.",
  "When the films are on for everyone (efb_film_all), a user who has not chosen one keeps the original start screen. Testers without a choice still start with Your badge.",
  "What's New: a version with nothing in it for a user now counts as seen.",
  "Today's splash is called Original in the settings and on the admin page."
 ],
 "stats": null
},
{
 "v": "5.68.0",
 "title": "Easier to read and use",
 "date": "2026-12-25",
 "sha": "313c813",
 "prev": "ae1d2d1",
 "summary": "v5.68.0: easier to read and use",
 "commits": 1,
 "items": [
  {
   "icon": "🌤",
   "title": "Figures first",
   "desc": "Wind, crosswind, visibility and ceiling in large figures; the raw report is right below."
  },
  {
   "icon": "🚦",
   "title": "GO / NO-GO is off",
   "desc": "Switch it on in Settings → Weather & units."
  },
  {
   "icon": "🔍",
   "title": "Find by name",
   "desc": "Type part of a name in the search field."
  },
  {
   "icon": "📋",
   "title": "Dashboard list",
   "desc": "One line per airport, first on phones; cards are one tap away. Edit has Undo."
  },
  {
   "icon": "↔️",
   "title": "METAR and TAF side by side",
   "desc": "On an iPad on its side and on computers."
  },
  {
   "icon": "🔠",
   "title": "Easier to read",
   "desc": "Larger small print, lighter greys."
  },
  {
   "icon": "🛠",
   "title": "Fixes",
   "desc": "Dashboard cards are no longer cut off; the likely-runway sentence matches its bar."
  }
 ],
 "notes": [
  "METAR tab: renderMetarAnswer() fills #mAns and #mAns2 (large figures). efb_metar_first = answer (default) | raw, synced, Settings → Weather & units → METAR tab. What a report leaves out says \"Not reported\"; the flight category and the GO / NO-GO rule are unchanged.",
  "efb_no_go_banner_enabled now counts as off when the user never set it. When on, it is the GO / NO-GO bar on the METAR tab and the red strip on the other tabs. The TAF keeps its own GO / NO-GO line.",
  "Share (openShareSheet) holds briefing, print and copy. Spread, humidity and age moved to the top of Decoded view.",
  "Find an airport: #findPanel for the search field and the dashboard's add field. Own airports and the lists on board first, then /api/weather?type=search. The access-code check of a search is unchanged.",
  "Dashboard: efb_dash_layout = list | cards, on this device only; without a choice phones (smaller side under 600 px) start with the list. Edit replaces Arrange; a removed airport can be put back for 8 s. Report and the API usage chip moved below the airports.",
  "METAR and TAF share a page from 1000 px in landscape (class wx-pair on #wxPair and #tab-weather). An upright 12.9-inch iPad keeps its two columns. From 820 px the METAR tab no longer stays laid out behind other tabs.",
  "No text under 12 px except in drawings with their own scale; greys at least 4.5 to 1 in all 12 themes. Fixed on the way: Light winds table and Learn cards in Light, NOW line on the TAF chart in dashboard mode, white text on gold buttons.",
  "Readable in every look: quiz answers, airspace class letters, abbreviation filters, favourites headings, the TAF time bubble and the My API Usage window in Light; MVFR and LIFR badges in the themes with light blues and violets; the runway bars in Dark. In Light the chosen type in Report a problem and the chosen mode in Settings now show as chosen.",
  "\"Model disagrees with the current METAR\" never appeared while the METAR said VFR (category 0 was read as missing).",
  "Likely runway: the sentence under the 24 h strip names the change the strip shows (slight, short, light wind, preferred runway) instead of \"no change expected\". The flagged change and the choice of runway are unchanged.",
  "Dashboard cards: runway line and Forecast button wrap instead of cutting the headwind off. Notes at the bottom are centred from the first frame, and letters of the scrolling tabs no longer show beside the ⚙."
 ],
 "stats": null
},
{
 "v": "5.67.0",
 "title": "Three more startup films",
 "date": "2026-12-25",
 "sha": "ae1d2d1",
 "prev": "b0ea379",
 "summary": "v5.67.0: three more startup films",
 "commits": 1,
 "items": [
  {
   "icon": "🎬",
   "title": "Three more startup films",
   "desc": "Short final, Spool-up and From orbit (in testing).",
   "feature": "startfilms"
  }
 ],
 "notes": [
  "startfilm.js: FILMS gains final, fan and orbit; the list in index.html (top of #launchScreen) allows them. New files fan.webp, earth.webp and airports.bin; tiles-6.webp (six pictures) replaces tiles.webp. All film files together are about 0.5 MB.",
  "A phone that already has the films only fetches the new files, about 4 s after a start. Until then a new film falls back to the splash once.",
  "Short final and From orbit read only what the phone has saved: the station record and last report of the home airport, efb_coords_v1 and efb_multi_airports. No new lookups. Without a saved airport they play with runway 22 and without a home pin.",
  "Short final: the runway end with the most headwind in the saved report, the longest when that is equal. PAPI, threshold and runway markings follow the FAA layout. It is decoration, not advice.",
  "While the app is not ready, a film slows down before its opening instead of stopping, and speeds up again when the app is ready.",
  "Two slow starts still switch a device to the still picture, but picking another film clears that count.",
  "Lamps and airports are drawn in one batch, about a third of the work of drawing them one by one. pow() in the shaders never gets a negative number: on some graphics chips that gave a black dot with a glow on the runway.",
  "Admin → Access Codes → 🎛 Settings: Startup film (film, first open, later opens, saved weather). api/access.js: PRESET_RULES gains the four keys, preset_get also returns the features this user gets. The app applies them once (PRESET_KEYS in core.js), and the film plays from the next start."
 ],
 "stats": null
},
{
 "v": "5.66.0",
 "title": "Startup films",
 "date": "2026-12-25",
 "sha": "b0ea379",
 "prev": "bac8c0a",
 "summary": "v5.66.0: startup films for testers",
 "commits": 1,
 "items": [
  {
   "icon": "🎬",
   "title": "Startup films",
   "desc": "Two new start screens: Your badge and First light (in testing).",
   "feature": "startfilms"
  },
  {
   "icon": "🔘",
   "title": "Switches in Daylight",
   "desc": "A switch that is on is blue again."
  }
 ],
 "notes": [
  "New file /startfilm.js and folder /startfilm/ (textures, two fonts, tile picture; about 0.4 MB). Only users with the feature \"startfilms\" (Features in testing, starts on Testers) or an admin session download them.",
  "The script at the top of #launchScreen in index.html decides before the first paint: feature in efb_features_last, efb_start_film (badge | light | classic), _first and _later (full | short | off), efb_start_film_wx. Files are saved in the cache metar-go-film-1 about 4 s after a start (efb_film_ready), so the film plays from the next start, offline too.",
  "dismissSplash() hands over to the film (__startFilm.open) instead of fading; the status and access checks are unchanged, and the fixed 0.8 s wait is skipped while a film plays or when the choice is Off.",
  "Falls back to the splash: not started after 1.8 s, no WebGL 2, files cleared. Two slow starts = still picture, four = splash (efb_film_slow). Reduce Motion = still picture.",
  "The setting shows how the last start with a film went (efb_film_last): seconds until it began, frames a second, or why there was no film.",
  "Cockpit Night keeps its own start screen, and a seasonal start screen still gets its first showing.",
  "The update popup leaves out an item whose feature the user does not have (feature: 'startfilms' in releases.js); Version History lists everything.",
  "api/access.js: FEATURE_IDS gains startfilms; FEATURE_UNSET sets its mode to testers while the admin has not chosen one.",
  "styles.css: body.theme-daylight .toggle-slider no longer overrides the colour of a checked switch."
 ],
 "stats": null
},
{
 "v": "5.65.1",
 "title": "Learn tab by default",
 "date": "2026-12-22",
 "sha": "bac8c0a",
 "prev": "009b25d",
 "summary": "v5.65.1: learn is its own tab by default",
 "commits": 1,
 "items": [
  {
   "icon": "🎓",
   "title": "Learn has its own tab",
   "desc": "LEARN now sits in the tab bar. To move it back into Tools: Settings → Look & feel → Tabs."
  }
 ],
 "notes": [
  "efb_tab_prefs gains learnSet: true once the user picks where Learn lives. Until then LEARN_TAB_DEFAULT (true) decides, so saved prefs from tab reordering (learnAsTab false, no learnSet) now show the LEARN tab. Old prefs (no learnSet) with learnAsTab true count as a choice.",
  "Reset in Tabs goes back to the default: Learn as its own tab."
 ],
 "stats": null
},
{
 "v": "5.65.0",
 "title": "PIREPs and TFRs",
 "date": "2026-12-22",
 "sha": "009b25d",
 "prev": "68e46e1",
 "summary": "v5.65.0: pireps and tfrs on the map",
 "commits": 1,
 "items": [
  {
   "icon": "⛔",
   "title": "TFRs on the map",
   "desc": "US flight restrictions from the FAA, with times and altitudes."
  },
  {
   "icon": "✈️",
   "title": "PIREPs on the map",
   "desc": "Recent US pilot reports of turbulence, icing and weather, also in the route briefing."
  }
 ],
 "notes": [
  "Coverage is the US only (FAA TFRs; US PIREPs, AIREPs left out). The route briefing says \"Not covered\" for routes outside the US instead of \"none found\", notes when only part of a route is in the US, and counts TFRs that have no map area (nationwide or border notices) as not checked.",
  "PIREPs: aviationweather.gov bulk file aircraftreports.cache.csv.gz, /api/weather?type=pireps, shared Redis cache efb:awc:pireps (300 s), answer kept under 100 KB. AIREPs and rows without a position are left out.",
  "TFRs: tfr.faa.gov list and XNOTAM detail files, /api/weather?type=tfrs, shared cache efb:faa:tfrs (600 s), per-TFR efb:faa:tfr:<id> (6 h), refresh lock efb:faa:tfrs:lock (15 s). NOTAM times are read as UTC.",
  "Partial refresh: at most 6 detail requests at a time, none started after 7 s; missing ones are reported as partial and the list is then cached 60 s so the next call fills in.",
  "US coverage only. Route briefing: TFRs active during the flight within 3 NM of the route, PIREPs within 25 NM from the last 2 h.",
  "Advisory only: the FAA says its TFR site is not a sole source for preflight and recently entered NOTAMs may not be displayed."
 ],
 "stats": null
},
{
 "v": "5.64.0",
 "title": "DA40 navigation lab",
 "date": "2026-12-22",
 "sha": "68e46e1",
 "prev": "a46de2f",
 "summary": "v5.64.0: da40 navigation lab",
 "commits": 1,
 "items": [
  {
   "icon": "🧭",
   "title": "DA40 navigation lab",
   "desc": "A G1000 instrument lab in Learn → Aircraft → DA40, with the real VORs near Mather."
  }
 ],
 "notes": [
  "DA40: navigation.html (0.3 MB, first in Avionics; scripts-only sandbox: no storage, no network requests, no inner frames; its lesson postMessage to the parent is ignored). Built from mechanic-animation claude/classroom-logic-fixes (lab commit cd7122a).",
  "The lab follows the G1000 Pilot's Guide for the DA40 and the school's aircraft as confirmed by the owner on 2026-12-22: WAAS GIA 63W, ADF, no DME, no autopilot, no synthetic vision. Two-level softkeys; BRG1 and BRG2 with GPS-distance windows; ADF with a labelled training NDB (TRN 365 kHz); WAAS messages in the Alerts window; transponder; timer and references with the school's speeds (Glide 73, Vr 59, Vx 64, Vy 67); nearest airports from FAA NASR 2026-11-26 and d-TPP 2612 with Direct-To; inset map with one labelled training traffic target; arc HSI; ILS glideslope and LPV glidepath.",
  "Checked: the lab's own tests (27 cases), a browser pass over every case and softkey level with no errors, and the app's syntax, API and DA40 smoke tests."
 ],
 "stats": null
},
{
 "v": "5.63.9",
 "title": "DA40 rudder travel",
 "date": "2026-12-22",
 "sha": "a46de2f",
 "prev": "9d2b6e2",
 "summary": "v5.63.9: da40 rudder travel",
 "commits": 3,
 "items": [
  {
   "icon": "🔧",
   "title": "DA40 rudder travel",
   "desc": "The Aerodynamics lab's rudder now moves 24° left and 26° right, like the school's DA40."
  }
 ],
 "notes": [
  "aerodynamics: rudder 24 left / 26 right instead of 24 both ways, the type certificate value for the large rudder (MAM 40-113, factory-fitted from serial 40.363). The school's aircraft has a four-digit serial (owner, 2026-12-22), so aircraft, flight-controls and cooling keep their 24/26. Only the 3D rudder pose changes.",
  "A first 5.63.9 build set 29 left / 31 right for a serial below 40.363; it was reverted on the dev branch (9a55c1a) before release.",
  "Rebuilt from mechanic-animation claude/classroom-logic-fixes (017fca1). Checked: the owner's aerodynamics tests, a page diff against 5.63.8 (only the rudder lines change), and a browser check of the yaw lesson with no console errors."
 ],
 "stats": null
},
{
 "v": "5.63.8",
 "title": "DA40 lab fixes",
 "date": "2026-12-22",
 "sha": "9d2b6e2",
 "prev": "b98ec0b",
 "summary": "v5.63.8: da40 lab fixes",
 "commits": 2,
 "items": [
  {
   "icon": "🛩️",
   "title": "DA40 lab fixes",
   "desc": "Corrected failure displays in the G1000 trainer and signal paths, the starter timing, the audio panel and the aileron travel."
  },
  {
   "icon": "🔧",
   "title": "DA40 3D models",
   "desc": "Engine and airframe models now match the manuals: ignition leads, intake ports, fuel nozzles, starter, control rods, brake lines and tank feeds."
  }
 ],
 "notes": [
  "Rebuilt from the owner's mechanic-animation source (branches claude/sim-logic-fixes and claude/classroom-logic-fixes), with the 5.63.7 wording carried into the source.",
  "3D models re-exported with Blender 4.3.2 from mechanic-animation claude/da40-3d-fixes (9de05bf); classroom pages from claude/classroom-logic-fixes (e76738d).",
  "engine, engine-lab, starting, induction, oil, ignition, fuel and g1000-sim: each magneto fires one plug in every cylinder; cylinders 2 and 4 have the intake port forward; injector nozzles sit in the intake ports (AMM 73-00-00); starter at the lower front left. engine-lab's model now withdraws the pinion when the key returns to BOTH. ignition keeps the school run-up order.",
  "aircraft and flight-controls: elevator and flap push rods keep a constant length; brake lines run copilot cylinder, pilot cylinder, parking valve, caliper; each tank has its own line to the selector, then a gascolator. cooling: rebuilt around the new aircraft model.",
  "aircraft: now the classroom build, like flight-controls: 1.83 m MT propeller (5.63.7 drew about 1.88 m) and elevator 18 up / 17 down, the TCDS setting with MAM 40-227 (Note 13); long-range-tank aircraft without it have 23 up / 16 down. Manual link becomes the Diamond portal.",
  "g1000-sim and g1000-paths: course pointer straight up after AHRS or heading loss; on air data failure the TAS box is crossed out and the transponder shows ALT × in yellow; no autopilot keys or labels (this aircraft has none). g1000-paths: no CDI deviation bar in dead reckoning (Garmin CRG); map stays up in DR, marked unreliable without air data.",
  "electrical: the optional autopilot row becomes the GMA 1347 audio panel on the Main Avionics bus; COM 2 label without AFCS.",
  "starting and engine-lab: the key returns to BOTH before the starter pinion withdraws (AMM 80-00-00); engine-lab drops the 'withdraws it early' note.",
  "aerodynamics: differential ailerons, 20 degrees up and 13 down (TCDS, AMM 06-00-00).",
  "Checked: the owner's build tests, model measurements on the exported files, page diffs against 5.63.7 (only models, part positions and the aircraft text above change), browser checks of each fix with no console errors, and every control on all 17 pages in the app frame."
 ],
 "stats": null
},
{
 "v": "5.63.7",
 "title": "DA40 corrections",
 "date": "2026-12-21",
 "sha": "b98ec0b",
 "prev": "48f674a",
 "summary": "v5.63.7: da40 corrections",
 "commits": 1,
 "items": [
  {
   "icon": "🛩️",
   "title": "DA40 corrections",
   "desc": "DA40 pages checked against the flight manual supplements: corrected starting, propeller and electrical details, and pilot actions in the G1000 trainer."
  }
 ],
 "notes": [
  "Audit of the 17 DA40 pages against the EASA and FAA type data sheets, the Garmin G1000 AFMS 190-00492-11 Rev 8 (0321.23), the G1000 power distribution diagram, the MT-Propeller AFMS 6.01.01-CS0601 Rev A (MTV-12-B/183-59b), the Lycoming IO-360-M1A manual and the school's normal procedures (Rev 9). The Diamond AFM Rev 10 and AMM Rev 7 arrived during the release and were checked too (see below).",
  "Synced 11 pages to the owner's newer classroom build (mechanic-animation da40-classroom bd3f59a): brakes, cooling, engine, engine-lab, flight-controls, fuel, ignition, induction, oil, pitot-static, starting. Third-party manual links become Diamond portal references, engine says DA40-180, ignition uses the school run-up order R-BOTH-L-BOTH. cooling keeps the ?cabin switch. aircraft.html not synced: the newer build changes the elevator label from 23 up / 16 down (TCDS, long-range tank) to 18 up / 17 down (the edge of the AMM 06-00-00 rigging range, 17-18 up / 16-17 down); kept until the aircraft's configuration is confirmed.",
  "starting: pump step labelled as the school SOP with the AFMS difference; the key must be released for the pinion to withdraw; mixture rapidly RICH; data label Fuel pump. engine-lab: same key-release wording (its baked animation still withdraws the pinion early; to fix in the source).",
  "propeller: lever range 2,100-2,700 RPM (2,700 is take-off and maximum continuous with the 183-59b); governor models from the MT supplement.",
  "electrical: GMA 1347 audio panel on the Main Avionics bus (power distribution diagram). flight-controls: rudder profile title TOP VIEW. aerodynamics: slip message no longer claims a slip at wings level or calm air with crosswind set.",
  "Checked against the Diamond DA40-180 AFM 6.01.01-E Rev 10: brakes says to apply toe pressure before pushing the parking lever up (7.5); aerodynamics gives the 2,407 lb landing mass unless MAM 40-123 or OAM 40-283 is fitted (2.7) and labels the 102.0 in aft limit as standard tank (2.8).",
  "g1000-sim: pilot actions from the AFMS in the debrief for alternator, engine data, air data, AHRS, PFD and MFD failures; low-tank case names the imbalance limit; loss-of-combustion case notes the alternator may keep turning.",
  "Checked in Chromium in the app's sandboxed frame: every control on all 17 pages, no script errors, no outside requests."
 ],
 "stats": null
},
{
 "v": "5.63.6",
 "title": "More DA40 systems",
 "date": "2026-12-21",
 "sha": "48f674a",
 "prev": "4b97710",
 "summary": "v5.63.6: more da40 systems",
 "commits": 1,
 "items": [
  {
   "icon": "🛩️",
   "title": "More DA40 systems",
   "desc": "Aerodynamics, engine cooling, cabin heat, and two G1000 scenario pages in a new Avionics group."
  }
 ],
 "notes": [
  "DA40: aerodynamics.html (3.2 MB, Airframe, after Aircraft; scripts-only sandbox; its lesson postMessage to the parent is ignored by the app), cooling.html (8.9 MB, Powerplant, after Oil), g1000-sim.html (5.5 MB) and g1000-paths.html (0.1 MB) in a new Avionics group (DA40_GROUPS). The owner's Cooling and Cabin uploads were the same page (switch button inside), so one file serves both: the Cabin entry (Systems) opens cooling.html?cabin, the page's one change is let cabin = URLSearchParams has 'cabin', and the service worker caches /da40/ by path, so one offline copy.",
  "The G1000 trainer is scenario practice (failures, menu study, blind challenge), not a full G1000, and its card says so.",
  "Both G1000 pages build inner frames (srcdoc: linked cockpit, 3D cutaways) that must reach the page; under the scripts-only sandbox each document has its own opaque origin and they failed with SecurityError. DA40_PAGES entries can now set sameOrigin: true, which adds allow-same-origin to the frame for that page only (set before every src change). Both pages were checked: no external scripts or requests, no storage access; the full-screen link already opens every DA40 page unsandboxed.",
  "Checked in Chromium in the app's sandboxed frame: all three files load with no errors and no outside requests; ?cabin opens on Cabin air; the G1000 linked cockpit and Engine cutaway view work with same origin.",
  "Tests: DA40 tests cover the new cards, groups, files, the shared cabin file and the per-page sandbox."
 ],
 "stats": null
},
{
 "v": "5.63.5",
 "title": "Satellite on phones",
 "date": "2026-12-19",
 "sha": "4b97710",
 "prev": "e3d82f5",
 "summary": "v5.63.5: satellite on phones",
 "commits": 1,
 "items": [
  {
   "icon": "🛰️",
   "title": "Satellite on phones",
   "desc": "Satellite now also shows on devices that opened the map before the last update."
  }
 ],
 "notes": [
  "5.63.4 rejected the Esri entry that 5.63.3 saved in efb_tile_cfg (static-tiles imagery URL) but still kept that saved config for 24 h, because the age check looked at the raw entry. Devices that opened the map on 5.63.3 showed 'Satellite imagery is not set up right now' until it expired (seen on the owner's phone; the iPad had no recent copy).",
  "core.js getMapTileConfig: the age limit uses the checked entry: 24 h for a valid Esri entry, 1 h with no key, and an old-format entry is fetched again at once.",
  "Test: map layers test saves an old-format, a current and a keyless config and counts /api/map-config requests (1, 0, 0 new)."
 ],
 "stats": null
},
{
 "v": "5.63.4",
 "title": "Satellite map fix",
 "date": "2026-12-19",
 "sha": "e3d82f5",
 "prev": "91b4ae7",
 "summary": "v5.63.4: satellite map fix",
 "commits": 1,
 "items": [
  {
   "icon": "🛰️",
   "title": "Satellite map fix",
   "desc": "Satellite imagery shows again; if it can't load, the default map comes back instead of a black screen."
  }
 ],
 "notes": [
  "5.63.3 asked the ArcGIS Static Basemap Tiles service for an arcgis/imagery style it does not have (its satellite tab lists only imagery/labels), so every tile was refused and the map went black under the Esri credit.",
  "Satellite now uses keyed World Imagery tiles (ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile, 256 px, ?token=), the URL Esri's own JS SDK uses for keyed imagery; the dark-gray fallback stays on the static service. core.js _esriFrom only accepts these URLs, so a saved 5.63.3 config is refetched.",
  "api/map-config.js: the key is trimmed and stripped of wrapping quotes; the reply adds esriStatus (ok, missing or malformed, never the key) for diagnosis.",
  "app.js: if Satellite gets 4 tile errors and no tile loads, the default map returns and the panel says imagery is not loading; picking a style again retries.",
  "Checked in Chromium against the real World Imagery service: 20 tiles at zoom 10 answered 200 and the map shows imagery with 'Powered by Esri'.",
  "Tests: API tests for esriStatus, key cleaning and the imagery URL; map layers test covers the new URL, the fallback and the retry."
 ],
 "stats": null
},
{
 "v": "5.63.3",
 "title": "Satellite map update",
 "date": "2026-12-19",
 "sha": "91b4ae7",
 "prev": "ab0d5f3",
 "summary": "v5.63.3: satellite map update",
 "commits": 1,
 "items": [
  {
   "icon": "🛰️",
   "title": "Satellite map update",
   "desc": "Satellite imagery now comes through Esri's licensed service, sharp on Retina screens."
  }
 ],
 "notes": [
  "Esri's terms for its own ArcGIS Online items (tou_summary.pdf, 21 Apr 2025) require Esri software or an ArcGIS subscription, and its attribution page requires 'Powered by Esri' with open source libraries. The Satellite style and the dark fallback map used keyless server.arcgisonline.com tiles from Leaflet without that text.",
  "api/map-config.js: esriTiles(ESRI_API_KEY) adds esri { imagery, dark } URL templates (ArcGIS Static Basemap Tiles service, static-map-tiles-api.arcgis.com, arcgis/imagery and arcgis/dark-gray, 512 px, ?token=) to the reply; works with or without CARTO_TILE_KEY; malformed key ignored; behind the access gate like the CARTO key.",
  "core.js: getMapTileConfig keeps { url, esri, ts } (24 h, 1 h while no Esri key); base map = CARTO, else Esri dark gray (keyed), else the last saved config of any age, else no base tiles (pins and overlays still show). FALLBACK_TILE_CFG (keyless Esri) removed. esriTileOpts: 512 px tiles drawn at 256 px on 2x+ screens, else 512 px with zoomOffset -1. ESRI_POWERED credit on Esri layers and on the FAA chart layers (ArcGIS Online services).",
  "app.js: Satellite uses mapEsriUrl('imagery'); _mapBaseApply swaps layers by URL (the keyed URL can arrive after the style is picked); without a key the default map stays and the panel says satellite is not set up.",
  "sw.js: server.arcgisonline.com removed from TILE_HOSTS and its cached tiles purged on activate; Esri tiles are never cached by the service worker (Esri allows offline use only through its own packages).",
  "Checked in Chromium with a dummy key and stand-in tiles: 2x screen zoom 10 requests imagery level 10 (20 tiles), 1x level 9 (9 tiles), every URL carries the token, credit reads 'Powered by Esri | Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community'; without a key the note shows and the default map stays.",
  "Tests: API test for the Esri key; map layers test covers Satellite without and with a key, tile sizes, base-map order, no keyless fallback, URL check and the FAA credit."
 ],
 "stats": null
},
{
 "v": "5.63.2",
 "title": "Sharper FAA charts",
 "date": "2026-12-16",
 "sha": "ab0d5f3",
 "prev": "4764b0e",
 "summary": "v5.63.2: sharper faa charts",
 "commits": 1,
 "items": [
  {
   "icon": "🔍",
   "title": "Sharper FAA charts",
   "desc": "VFR and IFR charts are crisp on iPad, iPhone and Retina screens."
  }
 ],
 "notes": [
  "app.js: _faaTileOpts(devicePixelRatio). On screens of 1.5x or more the FAA chart layers use tileSize 128 + zoomOffset 1 + maxNativeZoom 11, so each map zoom shows the next FAA level at half size (level 12, about 38 m a pixel, stays the most detailed; level 13 does not exist). About 3-4x the chart images per screen on those devices. 1x screens unchanged. Checked in Chromium at 2x: zoom 10 loads level 11 (63 images, all 200), zoom 12 loads level 12 (no 404s).",
  "Tests: map layers test checks the 1x / 2x / 3x options, and the live layer against the browser's own screen density (WebKit CI runs at 2x). The dashboard map window test now waits, before every measurement, until no motion is running on the map or its bar (WebKit CI twice measured mid-motion)."
 ],
 "stats": null
},
{
 "v": "5.63.1",
 "title": "Chart edition check",
 "date": "2026-12-16",
 "sha": "4764b0e",
 "prev": "341201c",
 "summary": "v5.63.1: chart edition check",
 "commits": 1,
 "items": [
  {
   "icon": "🗺️",
   "title": "Chart edition check",
   "desc": "FAA chart styles show the chart edition and warn if a next edition is posted early."
  }
 ],
 "notes": [
  "app.js: MAP_BASES vfr/ifr carry the FAA ArcGIS item id; _mapChartAgeCheck also reads the item summary (www.arcgis.com/sharing/rest/content/items/<id>?f=json, CORS allowed) whose snippet names the edition ('Updated with the latest charts on 10/29/2026'). _mapChartEdition parses MM/DD/YYYY or MM-DD-YYYY. Note: edition after the one in force = orange 'next FAA charts, not in force yet'; same day = current; otherwise the 5.63.0 tile Last-Modified check (a stale summary with fresh images still counts as current). Either source alone is enough.",
  "Tests: map layers test covers current, early next edition, stale summary with fresh images, old edition, and date parsing. The dashboard map window test waits for the open motion to end before measuring the iPad window (WebKit CI measured mid-motion)."
 ],
 "stats": null
},
{
 "v": "5.63.0",
 "title": "Map styles",
 "date": "2026-12-16",
 "sha": "341201c",
 "prev": "2d080b3",
 "summary": "v5.63.0: map styles",
 "commits": 1,
 "items": [
  {
   "icon": "🗺️",
   "title": "Map styles",
   "desc": "◫ Layers on the dashboard map: Satellite, FAA VFR sectional or IFR low chart."
  },
  {
   "icon": "🖥️",
   "title": "Map window on iPad and computer",
   "desc": "The dashboard map opens full screen, like on a phone."
  }
 ],
 "notes": [
  "app.js: MAP_BASES (default / sat / vfr / ifr), mapBaseSet, _mapBaseApply, Map style buttons at the top of #mapLayersPanel; pref efb_map_base (synced). Satellite = Esri World_Imagery (server.arcgisonline.com), replaces the default tiles. FAA charts = tiles.arcgis.com/tiles/ssFJjBXIUyZDrSYZ (FAA Aeronautical Information Services) VFR_Sectional and IFR_AreaLow, zoom 8-12 native (scaled up past 12), over the default map; note says US only, not for navigation, and zoom in below 8. Chart date: one CONUS tile (z8/97/58) is read with a CORS HEAD request; its Last-Modified is compared with the 56-day edition in force (chartSupplementAt, same dates as the FAA sectional cycle: 29 Oct 2026, next 24 Dec 2026) and the panel shows the date or an orange warning when the images are older.",
  "core.js: addBaseTiles returns the layer (map._efbBase); SYNC_KEYS adds efb_map_base; map guide mentions Map style. sw.js: World_Imagery tiles are not kept in the tile cache (large); FAA chart host is not cached by the service worker, so an old chart edition is never kept offline.",
  "Map window on every screen size: core.js _dashPhone() returns true (the inline iPad map and saved efb_dash_view = map are no longer used); mapFullscreen closes back to Grid at any width; the resize handler only re-lays out the open window.",
 "Tests: Leaflet stub records tile layers; the dashboard map window test checks the window at 1024 px (fills the screen, Close returns to Grid, stays open when the screen widens); map layers test checks the four styles, saved choice, FAA zoom range and that satellite removes the default tiles."
 ],
 "stats": null
},
{
 "v": "5.62.5",
 "title": "DA40 pages updated",
 "date": "2026-12-15",
 "sha": "2d080b3",
 "prev": "da29f44",
 "summary": "v5.62.5: da40 pages updated",
 "commits": 1,
 "items": [
  {
   "icon": "🛩️",
   "title": "DA40 pages updated",
   "desc": "Newer propeller, electrical, flight controls, pitot-static and starting pages."
  }
 ],
 "notes": [
  "DA40: propeller.html (MTV-12-B/183-59b, 1.83 m, 11-30 deg), electrical.html (G1000 wording), flight-controls.html, pitot-static.html and starting.html replaced with the owner's updated files (checked: no external scripts, no storage access). Oil, engine-lab and fuel uploads were identical to the live files. The separate 'DA40-Propeller' upload (older page without the quiz) and the 'Dual G1000' page (owner: same as the G1000 simulator) were not added."
 ],
 "stats": null
},
{
 "v": "5.62.4",
 "title": "Airspace corrections",
 "date": "2026-12-15",
 "sha": "da29f44",
 "prev": "f4e3360",
 "summary": "v5.62.4: airspace corrections",
 "commits": 1,
 "items": [
  {
   "icon": "🗺️",
   "title": "US Airspace corrections",
   "desc": "Transponder, ADS-B, special VFR and Class G wording now match the current rules."
  }
 ],
 "notes": [
  "US Airspace tool checked against eCFR 14 CFR 91.117/91.131/91.155/91.157/91.211/91.215/91.225, 61.95, 71.33/71.71 (as of 2026-12-11) and AIM ch. 3. Fixes: transponder at and above 10,000 ft MSL applies in all airspace (Class D/E/G text no longer says none); transponder vs ADS-B Out card split (Gulf of America rule is ADS-B only); Class G band labels '1,200 ft AGL or less' / 'above 1,200 ft AGL'; 1,200 ft AGL note no longer shown for Class E; Class A Alaska and Class E 14,500 ft limits; Class B RNAV option and Appendix D section 4 student rule; warning-area wording; oxygen 'provided' for all occupants above 15,000 ft cabin altitude; SVFR 1 SM ground visibility for takeoff and landing; new 'Airport surface areas (VFR)' card for 91.155(c)/(d)."
 ],
 "stats": null
},
{
 "v": "5.62.3",
 "title": "DA40 propeller update",
 "date": "2026-12-15",
 "sha": "f4e3360",
 "prev": "272ac64",
 "summary": "v5.62.3: da40 propeller update",
 "commits": 1,
 "items": [
  {
   "icon": "🌀",
   "title": "Propeller page updated",
   "desc": "A fuller DA40 propeller study: governor, hub, airflow and a quiz."
  }
 ],
 "notes": [
  "DA40: public/da40/propeller.html replaced with the owner's updated study page (2.4 MB; checked: no external scripts, no storage access). Same file name; the version bump gives a new service-worker cache, so the old copy is not served."
 ],
 "stats": null
},
{
 "v": "5.62.2",
 "title": "More DA40 systems",
 "date": "2026-12-14",
 "sha": "272ac64",
 "prev": "55b0562",
 "summary": "v5.62.2: more da40 systems",
 "commits": 1,
 "items": [
  {
   "icon": "🛩️",
   "title": "More DA40 systems",
   "desc": "New 3D pages: flight controls, brakes, electrical, pitot-static, engine starting and an engine lab."
  }
 ],
 "notes": [
  "DA40: brakes.html (2.0 MB, Airframe), electrical.html (2.2 MB, the first entry in the Systems group), engine-lab.html (5.0 MB, after Engine), starting.html (5.0 MB, after Ignition), flight-controls.html (3.4 MB, Airframe) and pitot-static.html (1.0 MB, Systems) added to DA40_PAGES; all checked for external scripts and storage access (none). The DA40 systems test now checks the empty-group rule by taking the Systems entries out for a moment."
 ],
 "stats": null
},
{
 "v": "5.62.1",
 "title": "DA40 engine systems",
 "date": "2026-12-14",
 "sha": "55b0562",
 "prev": "32ab941",
 "summary": "v5.62.1: da40 engine systems",
 "commits": 1,
 "items": [
  {
   "icon": "🛩️",
   "title": "More DA40 systems",
   "desc": "New 3D pages: induction, ignition and oil."
  }
 ],
 "notes": [
  "DA40: three new self-contained pages in public/da40/ (induction.html 4.2 MB, ignition.html 3.7 MB, oil.html 3.6 MB; no external scripts, no storage access) added as DA40_PAGES entries in the Powerplant group, ordered engine, induction, fuel, ignition, oil, propeller. Learn card and admin label now read \"aircraft and engine systems\"."
 ],
 "stats": null
},
{
 "v": "5.62.0",
 "title": "Learn & DA40",
 "date": "2026-12-14",
 "sha": "32ab941",
 "prev": "eb6ed41",
 "summary": "v5.62.0: learn & da40",
 "commits": 1,
 "items": [
  {
   "icon": "📚",
   "title": "Compact Learn",
   "desc": "Smaller Learn cards so everything fits on one screen."
  },
  {
   "icon": "🛩️",
   "title": "DA40 systems",
   "desc": "DA40 opens on a list of systems; switch from the menu at the top."
  }
 ],
 "notes": [
  "Learn: #learn-menu cards are now .learn-card (icon .lc-ic, title .lc-t, one-line subtitle .lc-s with the full text in title=) in .learn-grid, styled only inside #learn-menu (2 columns, gap 8px under 700px; auto-fill minmax(220px,1fr), gap 10px from 700px; min-height 56px). The Best N streak is an inline chip after the title; ids, data-tool-id, onclick, admin hide and heading auto-hide are unchanged. #tools-menu cards are untouched. DA40: DA40_PAGES is an ordered array {key, group, icon, short, name, file, size, desc} with DA40_GROUPS (Airframe, Powerplant, Systems; empty groups hidden). openTool('da40') shows #da40Grid (no iframe); a card calls setDa40Page(key), which shows #da40Viewer: one sticky row (‹ Systems, #da40Select with an optgroup per group, ⤢ full-screen link) above the same lazy sandboxed frame (_da40Fit, listeners removed in da40Unload). ‹ Systems (da40ShowGrid) removes the frame; the tool header back arrow goes viewer -> grid -> Learn. The last system is remembered for the session only. The sw.js /da40/ route already covers any file name."
 ],
 "stats": null
},
{
 "v": "5.61.0",
 "title": "Settings & Help",
 "date": "2026-12-14",
 "sha": "eb6ed41",
 "prev": "284850c",
 "summary": "v5.61.0: settings & help",
 "commits": 1,
 "items": [
  {
   "icon": "⚙",
   "title": "Settings & Help in one place",
   "desc": "Settings and Help now open from the ⚙ at the end of the tab bar, grouped and searchable."
  },
  {
   "icon": "🛩️",
   "title": "DA40 easier on phones",
   "desc": "The model switcher stays on screen and the 3D view fits your phone."
  }
 ],
 "notes": [
  "The SETTINGS and HELP tabs are gone: #settingsHub (a full-screen sheet on phones, a 720px panel from 700px wide; Done, Esc or a backdrop click closes it) opens from the gear button #hubBtn at the end of #mainTabs (bottom of the sidebar from 820px). The list is grouped (Flying, Display, Account, Help) with a live search over each row's title, subtitle and a keyword list built from that page's own labels when the hub opens. Rows push the existing Settings pages (same markup and ids, moved into the hub), the User guide (the old HELP tab content, now #helpGuide) and About (Help & Feedback, Admin Console link, version); Tools & data holds Abbreviation Search Default and Data & Storage, formerly on Help & app. What's new opens the guide on Version History; Report a problem opens the report sheet. setTab('settings') and setTab('help') still work (they open the hub; help = User guide), openSettingsPage('help') opens About, getTabOrder no longer lists settings or help. DA40 tool: the page switcher (#da40Bar) is sticky under the tool header, buttons have icons and labels, the frame height is window.innerHeight minus the frame box top minus 12 (min 420) and refits on resize / orientationchange (listener removed in da40Unload), phones show a one-row info line without the description. Tab prefs: 'settings' and 'help' dropped from TAB_DEFAULT / TAB_PROTECTED and the Tabs list (old efb_tab_prefs entries are ignored); admin Tabs group loses tab:help. History: one entry for the hub, one more per open page."
 ],
 "stats": null
},
{
 "v": "5.60.0",
 "title": "Learn & Tabs",
 "date": "2026-12-14",
 "sha": "284850c",
 "prev": "093215e",
 "summary": "v5.60.0: learn & tabs",
 "commits": 1,
 "items": [
  {
   "icon": "📚",
   "title": "Learn box in Tools",
   "desc": "Trainers, references and DA40 3D moved to their own Learn box."
  },
  {
   "icon": "🗂️",
   "title": "Arrange your tabs",
   "desc": "Hide or reorder tabs in Settings; weather, INFO and Settings always stay. Learn can also be its own tab."
  }
 ],
 "notes": [
  "Tools: new Learn box (view 'learn', #learn-menu) holds PPL / Instrument / Aircraft cards moved out of #tools-menu; section headings hide when all their cards are hidden; Best streak line on Holding, VOR / CDI and US Airspace. Tabs: Settings → Look & feel → Tabs (efb_tab_prefs {order, hidden, learnAsTab}, synced); METAR/DASHBOARD and TAF/WEATHER share one order slot each; METAR, TAF, DASHBOARD, WEATHER, INFO and SETTINGS cannot be hidden. Admin Console: Tabs group ('tab:x' ids in the global hidden-tools list). Learn as its own tab: #learn-menu moves into #tab-learn; falls back to the Tools-page box when the tab is hidden."
 ],
 "stats": null
},
{
 "v": "5.59.0",
 "title": "Tools Update",
 "date": "2026-12-14",
 "sha": "093215e",
 "prev": "2e0cb2b",
 "summary": "v5.59.0: tools update",
 "commits": 2,
 "items": [
  {
   "icon": "🧰",
   "title": "Tools updated",
   "desc": "New trainers, a US airspace guide and DA40 3D models in Tools."
  }
 ],
 "notes": [
  "Trainers: Holding (entry quiz/calc/rules, wind correction, DME arc) and VOR / CDI (read, predict, calc, rules). US Airspace (was Airspace Mins): classes cross-section, animated VFR minimums with a can-I-fly check, special-use areas, rules, quiz; old cards under QUICK REF. Best streaks in localStorage efb_hold_best / efb_vor_best / efb_as_best. Fixes: crosswind runway numbers (27 = 270°), E6B input checks, unit formats and swap, great-circle stale result, weather-terms ranking, Morse quiz rounds and tones, 1:60 inHg warning, open-in-browser links for embedded pages. DA40 3D (Tools → Aircraft): aircraft, engine, propeller and fuel-injection pages in public/da40/, scripts-only sandboxed frame, loaded per tab, cached by the SW (da40Page). iPad/desktop: menu auto-fill grid; tools in a 760 px column, picture beside details at 1000 px+ (.tl-split)."
 ],
 "stats": null
},
{
 "v": "5.57.4",
 "title": "Admin Feature Update",
 "date": "2026-12-13",
 "sha": "2e0cb2b",
 "prev": "555bfe5",
 "summary": "v5.57.4: admin feature update",
 "commits": 2,
 "items": [
  {
   "icon": "🔧",
   "title": "Admin feature update",
   "desc": ""
  }
 ],
 "notes": [
  "Admin feature update."
 ],
 "stats": null
},
{
 "v": "5.57.3",
 "title": "User Feature Update",
 "date": "2026-12-13",
 "sha": "555bfe5",
 "prev": "1066a59",
 "summary": "v5.57.3: user feature update",
 "commits": 4,
 "items": [
  {
   "icon": "✨",
   "title": "User feature update",
   "desc": ""
  }
 ],
 "notes": [
  "User feature update."
 ],
 "stats": null
},
{
 "v": "5.56.1",
 "title": "Wishing Pond",
 "date": "2026-12-13",
 "sha": "1066a59",
 "prev": "c801532",
 "summary": "v5.56.1: wishing pond",
 "commits": 1,
 "items": [
  {
   "icon": "🪙",
   "title": "Wishing pond",
   "desc": "When your admin asks, tell them what you'd like next — or skip. Asked once."
  }
 ],
 "notes": [
  "Wishing pond: admin console → Control starts a round (api/access wish_start: note, 7–60 days; efb:config:wish), closes it (wish_stop, answers kept) and reads it (wish_state: answers newest first, skip count). get_config returns wish {id, note} only to an active code that has not answered or skipped (efb:wish:<id>:u:<CODE>, set once with NX, 180 days). wish_answer: mood 1–5, wish ≤1000, bug ≤500, optional anonymous (no code or name stored with the answer); 409 when already answered, 410 when closed. App: opens once when no other pop-up is up (efb_wish_done); Send folds the note into a paper plane that flies off, Skip drops a coin in the pond; plain fade with reduced motion.",
  "5.56.1: a round can be for chosen people only (wish_start to: [codes], existing codes, max 200); others do not get it and cannot answer (403). wish_state lists the chosen people as sent / skip / waiting; the admin card has Everyone / Chosen people with a searchable list of active users."
 ],
 "stats": null
},
{
 "v": "5.55.1",
 "title": "Airport Cameras",
 "date": "2026-12-13",
 "sha": "c801532",
 "prev": "75c1930",
 "summary": "v5.55.1: airport cameras, iPhone-style swiping",
 "commits": 1,
 "items": [
  {
   "icon": "🛩️",
   "title": "Airport cameras",
   "desc": "Aviation cameras at small airports in the map's Webcams layer (in testing)."
  },
  {
   "icon": "👆",
   "title": "iPhone-style swiping",
   "desc": "Natural swiping now pages like the iPhone home screen."
  }
 ],
 "notes": [
  "AviationWX.org as a second webcam source: api/map-config.js ?type=webcams merges Windy (switch 'webcams') and AviationWX (switch 'aviationwx', api/access.js FEATURE_IDS). AviationWX: GET https://api.aviationwx.org/v1/weathercam/bulk (no key; anonymous 50/min per IP), trimmed by trimAwx (one entry per airport, views with heading, 360 and 720 px jpg links, capture time; maintenance airports and non-aviationwx.org URLs dropped), cached 5 min in Redis efb:cams:awx (about 50 KB for 59 airports / 124 cameras), filtered by distance (max 250 km). Response adds sources {windy, aviationwx}: ok | off | no_key | refused | busy | error; 200 when at least one source has cameras, else the old status codes. App: blue-ringed pins, popup with every direction (heading, age; over 2 h marked), links to the 720 px picture and the airport page, credit 'Weather data from AviationWX.org' (required by their terms). Admin: second switch 'Airport cameras (AviationWX)' with tester ticks.",
  "5.55.1: pager style leaves a gap between the pages (swipeFeel().gap: Natural 20 px, Snappy 16 px, tuner slider 0–40 px); the attached page sits at page width + gap and a commit travels width + gap.",
  "Swipe: Natural preset is the pager again (threshold 40%, flick 0.30 px/ms, 340 ms) with a new 'iPhone' curve cubic-bezier(0.25, 1, 0.5, 1); a committed pager swipe settles in 4 × distance left / finger speed (160 ms to the preset time), so pages carry on at the finger's speed."
 ],
 "stats": null
},
{
 "v": "5.54.5",
 "title": "Swiping and Map Webcams",
 "date": "2026-12-13",
 "sha": "75c1930",
 "prev": "ac8cc24",
 "summary": "v5.54.5: smoother swiping, webcams on the map",
 "commits": 1,
 "items": [
  {
   "icon": "👆",
   "title": "Smoother swiping",
   "desc": "Swiping between tabs now follows your finger and slides the next tab in."
  },
  {
   "icon": "📷",
   "title": "Webcams on the map",
   "desc": "Live webcams in the map's Layers (in testing)."
  }
 ],
 "notes": [
  "app.js swipe navigation: once a touch is judged horizontal the active .view-section follows the finger. Feel from swipeFeel() (presets Natural / Snappy / Minimal / Gentle / Instant in SWIPE_PRESETS, device-only efb_swipe_feel {preset, custom}; tuner in Settings → Look & feel → Swipe feel with Copy settings). Pager style (default Natural, phones only): the neighbouring tab is shown absolutely positioned at the edge of #content-scroll and both move together; wider screens use slide. Slide style: the page slides/fades out, the next gets .swipe-in. Release past the threshold or a flick commits, otherwise it springs back. The resting translateY(8px) is kept (no jump); pages shown by a swipe get .swipe-committed (no reveal replay, opacity 1); setTab clears swipe markers. Settings sub-pages keep 5.44.1 behaviour. Reduce Motion and Instant: no movement.",
  "Map webcams: api/map-config.js ?type=webcams proxies the Windy Webcams API v3 (nearby search, server key WINDY_WEBCAMS_KEY, header x-windy-api-key; 503 when unset; area rounded to 0.25° / 25 km and cached 8 min in Redis efb:cams:*). app.js _mapCamUpdate / _mapCamLoad / _mapCamDraw: off by default (efb_map_webcams, synced), from zoom 6, radius = centre to map corner (max 250 km), client cache 5 min, 📷 markers in pane mapCam, popup with latest picture, place, age, windy.com link and credit. Kept inside map-config.js so the function count does not grow.",
  "5.54.5: Layers panel tells a refused Windy key (503 'Webcams key refused') apart from a missing one.",
  "5.54.4: admin.html shows who tests what: 🧪 Tester line on each user row, a 🧪 Testers (n) filter chip in Access Codes, and 'Testers (n): name (code), …' under each feature in 🔧 Tools (names open the user's page); refreshed after saving a user's features.",
  "5.54.3: features in testing. api/access.js FEATURE_IDS ['webcams'], modes off | testers | all in efb:config:features (unset = off); set_features (perm visibility, logged); testers = user record features: ['webcams'] via update; get_config returns features {id: bool} for the code plus feature_modes; user_detail returns features. map-config ?type=webcams answers 403 {feature:'off'} unless allowed (checked before the key). App: featureOn(id) from get_config (efb_features_last offline); the Webcams switch in Layers shows only when allowed. Admin: 🔧 Tools → Features in Testing (Off / Testers / Everyone); user page → Features in testing → tester tick.",
  "5.54.2: Natural preset is now the slide style (fade 0.3, slide-in 20%); Snappy keeps the pager. Drag width read once per drag (no layout read per frame); the attached neighbour tab gets will-change: transform. Frame meter (rAF gaps from drag start to settle) shown in the tuner as 'Last swipe on this device: N fps, slowest frame M ms' (window._swipePerf).",
  "styles.css: .swipe-in / @keyframes swipeIn (vars --swipe-from, --swipe-y, --swipe-dur, --swipe-ease, --swipe-op), .swipe-committed opacity 1, tuner styles (.sw-*)."
 ],
 "stats": null
},
{
 "v": "5.53.0",
 "title": "Theme Startup Update",
 "date": "2026-12-12",
 "sha": "ac8cc24",
 "prev": "004429c",
 "summary": "v5.53.0: theme startup update",
 "commits": 1,
 "items": [
  {
   "icon": "🛫",
   "title": "Theme startup update",
   "desc": "The start-up screen now matches your theme."
  }
 ],
 "notes": [
  "index.html: .launch-scene (ls-a, ls-b) and .launch-tod layers in #launchScreen; an inline script after it reads efb_theme, efb_hidden_themes_last and efb_appearance (Light / Auto via prefers-color-scheme) and adds ls-<theme> (default, cockpit, sectional, ifr, phosphor, contrast, aurora, sunset, graphite, light) plus data-tod from the local hour (dawn 5–8, day 8–17, dusk 17–20, night 20–5; not cockpit or contrast). Seasonal themes add no class. window.__launchScene holds the choice.",
  "styles.css LAUNCH SCENES block: CSS gradients only (no images); scene layers z-index 0 under the aircraft and title; every rule skips .xmas / .ny; animations (radar sweep, aurora drift, clouds) stop with prefers-reduced-motion."
 ],
 "stats": null
},
{
 "v": "5.52.0",
 "title": "Themes Update",
 "date": "2026-12-12",
 "sha": "004429c",
 "prev": "99c6b01",
 "summary": "v5.52.0: themes update",
 "commits": 1,
 "items": [
  {
   "icon": "🎨",
   "title": "Themes update",
   "desc": "Small improvements to the app themes."
  }
 ],
 "notes": [
  "app.js initThemeInner: end-of-season switch, once per user from 15 January (the phone's local date), with a synced once-only flag {from, to, at}. Applies when the saved theme is a seasonal one and the user did not pick it from the menu; it goes back to the theme saved by the earlier seasonal switch when that is a valid, non-seasonal, non-hidden theme, else Default. Toast after the launch screen. Nothing to switch: the flag is still written so it never checks again.",
  "setTheme(name, byUser): a menu pick records the seasonal theme picked (synced; empty for any other theme). The one-time Christmas switch no longer runs after the season, and the seasonal launch screens are skipped for users about to be switched back (index.html).",
  "Limitation: seasonal themes picked from the menu before 5.52.0 were not recorded, so those users are switched back too."
 ],
 "stats": null
},
{
 "v": "5.51.0",
 "title": "Light Mode",
 "date": "2026-12-12",
 "sha": "99c6b01",
 "prev": "d1353a2",
 "summary": "v5.51.0: Light mode for bright sun, with a Dark / Light / Auto switch in Look & feel",
 "commits": 1,
 "items": [
  {
   "icon": "☀️",
   "title": "Light mode",
   "desc": "A light look for reading in bright sun: a pale page, white cards, dark text and a deep blue accent. Flight-category colours use darker shades of green, blue, red and magenta so they read on white. Every tab, tool, settings page and window was checked; the map stays dark. Switch it in Settings → Look & feel → Appearance: Dark, Light, or Auto to follow your phone. Your theme is kept and comes back in Dark; seasonal themes keep their own look."
  },
  {
   "icon": "🎨",
   "title": "Small fixes for every theme",
   "desc": "Some titles in the Tools pages and the Go/No-Go day label now follow the theme's text colour instead of always being white."
  }
 ],
 "notes": [
  "app.js: Appearance setting efb_appearance ('dark' | 'light' | 'auto', synced 'str'; not in admin presets). setTheme applies theme-daylight instead of the theme class when appearanceIsLight() and the theme is not seasonal (christmas/newyear); efb_theme keeps the picked theme. Auto listens to matchMedia('(prefers-color-scheme: light)') changes. setTheme('daylight') (an older choice, sync or preset) migrates to appearance light + default theme. index.html: #appearanceSeg above App Theme, Daylight removed from the menu, admin theme lists and access.js PRESET_RULES.",
  "styles.css: body.theme-daylight (variables, joins the 5i skin) and a DAYLIGHT OVERRIDES block at the end: hand-picked rules for dark base panels (modal header, sheets, setup card, help sections, clock cards, strips); generated rules turning faint white fills and hairlines into faint ink; attribute selectors for inline dark backgrounds (#000–#1c1c1e → #f5f7fa, #222–#444 → #e8ecf1), white text inside them, light-grey text, dark borders; inline text colours remapped at a 'color:' boundary (amber → --warn, green → --success, #0a84ff → --accent, #8e8e93 → --sub-text, light blue/pink darker).",
  "tools-extension.js cwDraw: light dial colours under Daylight. index.html / tools-extension.js / app.js: card titles and the Go/No-Go midnight label use var(--text) instead of #fff.",
  "Checked with a contrast scan (visible text under 3:1) over 42 states: 11 tabs, 11 tools, 7 settings pages, 12 windows and the setup screens: none left except the dark map overlay, a gradient header (scan false positive) and TAF bar blocks without a flight category in mocked data. Smoke test runs the scan on six tabs."
 ],
 "stats": null
},
{
 "v": "5.50.0",
 "title": "Redesigned Themes",
 "date": "2026-12-12",
 "sha": "d1353a2",
 "prev": "98b4c2d",
 "summary": "v5.50.0: Cockpit Night, Sectional, IFR Enroute, Phosphor and High Contrast redesigned, and three new design themes: Aurora Glass, Golden Hour and Graphite",
 "commits": 1,
 "items": [
  {
   "icon": "🎨",
   "title": "Five themes redesigned",
   "desc": "Cockpit Night, Sectional Chart, IFR Enroute, Phosphor CRT and High Contrast each have their own page background, card style, buttons and headings instead of a few swapped colours. Sectional has faint terrain contours with chart magenta and blue; IFR Enroute a faint grid and cyan lines; Phosphor scan lines and a soft glow; High Contrast yellow selection with black text; Cockpit Night layered dim reds with easier-to-read grey text."
  },
  {
   "icon": "🌌",
   "title": "Three new design themes",
   "desc": "Aurora Glass (deep indigo with teal and violet light and frosted glass cards), Golden Hour (plum dusk under an amber sky glow) and Graphite (minimal charcoal with one teal accent). Pick one in Settings → Look & feel → App Theme. Flight-category colours stay green, blue, red and magenta in all of them."
  },
  {
   "icon": "📱",
   "title": "Themes hold on the Home Screen",
   "desc": "When the app is added to the Home Screen, the theme's own cards and background now show; before, every theme except the seasonal ones had the same grey glass cards there."
  }
 ],
 "notes": [
  "styles.css: theme blocks 5b–5h rewritten (sectional, ifr, phosphor, contrast; new aurora, sunset, graphite); cockpit variables retuned (sub-text #c8443a, 4.2:1 on cards, was 2.1:1). Each theme sets --th-* (title, glow, card, card-border, card-shadow, card-blur, line, chip, chip-border, chip-text, input, on-accent, pill, atmos); shared skin 5i paints page atmosphere, html colour, cards, sky panel, inputs, search box, tabs, chips, top bar, active pills, raw METAR text.",
  "Cause of the flat look in the installed app: the standalone 'liquid glass' block set every card to rgba grey with !important and the body to a navy gradient; only Christmas and New Year overrode it. The skin uses :is(body.<theme>) :is(cards) with !important, which outranks it. Default keeps the glass.",
  "Accents chosen so white text on them is at least 3.7:1 (40+ places use white on var(--accent)); Graphite and High Contrast use a light selection colour through their own pill rules. Rose palette reads the 6-digit --accent as before.",
  "app.js THEME_CLASSES and swatches (gradients for Aurora and Golden Hour); index.html menu, help text; admin.html ADMIN_THEMES; api/access.js preset allowlist; runway scene and settings icon colours per theme. Smoke test checks the eight themes under the home-screen glass style."
 ],
 "stats": null
},
{
 "v": "5.49.1",
 "title": "Forecast Wind and Small-Screen Fixes",
 "date": "2026-12-12",
 "sha": "98b4c2d",
 "prev": "1faf452",
 "summary": "v5.49.1: a TEMPO or PROB group that only forecasts weather no longer borrows the main wind; the large wind rose keeps its note and Close button in view on small phones; easier tab taps",
 "commits": 2,
 "items": [
  {
   "icon": "🌬️",
   "title": "Weather-only TEMPO groups show no wind",
   "desc": "A TEMPO or PROB group that forecasts only showers or low cloud, with no wind of its own, used to be shown with the main forecast wind, as if a second wind were expected. It now shows no wind and draws no dashed arrow; only groups that state a wind do."
  },
  {
   "icon": "📱",
   "title": "Large wind rose on small phones",
   "desc": "On short screens such as a 320×640 phone, the TEMPO note now sits right under the hour controls and the Close button stays pinned at the bottom of the window, so you no longer scroll to find either."
  },
  {
   "icon": "👆",
   "title": "Easier taps",
   "desc": "The tab bar's tap areas now cover the gaps between labels, the Dashboard's + Add button fits on the narrowest phones, and the Nearby airport chips are dark in cockpit mode."
  }
 ],
 "notes": [
  "core.js tafWindAt: a TEMPO/PROB temp's wind is _tafOwn(p).wind || null; it was the base wind when the group stated none. Found by checking tafWindAt against 32 real TAFs (about 936 airport-hours): no wrong prevailing winds; only weather-only TEMPO/PROB groups were wrong. Smoke test with an AVWX-shaped TAF fails without the fix.",
  "AVWX BECMG periods: from avwx-engine taf.py, transition_start is the window start and start_time the window end, so a BECMG wind applies from the end of its window; validEnd = max(period end) is correct for AVWX data.",
  "Layout sweep (742 screenshots, 6 widths, light/dark/cockpit): index.html #wrmNote moved right after #wrmTime; app.js large rose capped at 40% of the window height (was 45%); styles.css: sticky Close with a solid downward card-coloured shadow (cockpit override), .multi-add-input min-width 0, .tab::before extends 8 px each side, cockpit .nearby-btn dark. Smoke test at 320×640."
 ],
 "stats": null
},
{
 "v": "5.49.0",
 "title": "TEMPO Wind on the Wind Rose",
 "date": "2026-12-11",
 "sha": "1faf452",
 "prev": "30d2d19",
 "summary": "v5.49.0: at a forecast hour the large wind rose draws a TEMPO or PROB wind as a dashed arrow, orange or red against your crosswind limit",
 "commits": 1,
 "items": [
  {
   "icon": "🌬️",
   "title": "TEMPO wind drawn on the wind rose",
   "desc": "When you pick a forecast hour in the large wind rose and a TEMPO or PROB group is in force, its wind now appears as a dashed arrow with an outlined marker on the ring, next to the solid arrow for the main forecast wind. It is red when its gusts would put the crosswind on your runway over your limit, orange otherwise, and the note below starts with the same dashed mark. The longer arrow is the stronger wind."
  }
 ],
 "notes": [
  "app.js: WindRose2.draw takes o.alt = [{dir (true), spd, gust, label}] (at most two): a dashed shaft and arrowhead plus an outlined bezel marker, drawn under the main arrow; colour pal.danger when |sin(dir − runway)| × max(spd, gust) > maxXW, else pal.warn. With alt winds, every arrow uses one speed scale (minimum 35% of full length); without, the main arrow is unchanged. The label placement treats the dashed shafts as obstacles.",
  "app.js: only the large view passes alt (roseWind(true) → W.fc.temps with a numeric direction); _roseTempLabel shared with the note text. canvas.dataset.alts records what was drawn (e.g. 'TEMPO:over').",
  "No text on the rose for the dashed arrow: a TEMPO pill had no free spot on crossing runways (tried at the arrow tail and from its middle). Instead each note line starts with a .rn-dash mark in the arrow colour.",
  "Help: Wind Rose entry mentions the dashed arrow. Tests: smoke test for Now / +1h (none), +6h over the limit on 18 (red), within the limit on 27 (orange), the page rose untouched and back to Now."
 ],
 "stats": null
},
{
 "v": "5.48.1",
 "title": "Steadier Large Wind Rose",
 "date": "2026-12-11",
 "sha": "30d2d19",
 "prev": "ca1b577",
 "summary": "v5.48.1: a sideways swipe inside the large wind rose or any other open window no longer changes the tab behind it; the Close button's focus ring follows the theme",
 "commits": 1,
 "items": [
  {
   "icon": "👆",
   "title": "No tab change behind open windows",
   "desc": "Swiping sideways inside the large wind rose, for example when your finger slips off the time slider, no longer changes the tab behind it. The same now holds for every pop-up window, such as Nearby airports and AWOS."
  },
  {
   "icon": "🔴",
   "title": "Close button ring in cockpit mode",
   "desc": "The outline around the large wind rose's Close button is now red in cockpit mode (blue otherwise) instead of a bright browser ring."
  }
 ],
 "notes": [
  "app.js: the tab-swipe handler's blocked() also ignores touches inside any .modal-overlay (windRoseModal, nearbyModal, awosModal, apiStatsModal, legendModal, cardGroupPickerModal, usLinkModal, printPreviewModal). Before, a horizontal swipe on the large wind rose switched METAR → TAF behind the open view (reproduced in Chromium).",
  "styles.css: #windRoseModal .rose-modal-close:focus-visible uses a 2 px var(--accent) outline; the browser default (outline: auto) was a light ring, harsh in cockpit mode. The view focuses Close on open.",
  "Tests: smoke test for the swipe inside the large view (where the browser can construct Touch; WebKit cannot) and the focus ring colour in cockpit mode."
 ],
 "stats": null
},
{
 "v": "5.48.0",
 "title": "Wind Rose at a Forecast Time",
 "date": "2026-12-11",
 "sha": "ca1b577",
 "prev": "ca86a9a",
 "summary": "v5.48.0: tap the wind rose to see the TAF wind at +1, +2, +3 or +6 hours or any hour on a slider, with TEMPO gust crosswind and a better-runway hint",
 "commits": 2,
 "items": [
  {
   "icon": "🕒",
   "title": "Wind rose at a forecast time",
   "desc": "Tap the wind rose, then tap +1h, +2h, +3h or +6h, or drag the slider, to see the TAF wind at that hour on your runway: the arrow, headwind and crosswind all update. A TEMPO or PROB group in force then is shown with its crosswind in gusts, in red if it is over your limit, and if another runway would be clearly better then, it is named. The rose on the page keeps showing the current METAR."
  }
 ],
 "notes": [
  "core.js: tafWindAt(tafData, units, date) returns the prevailing TAF wind (FM/BECMG base) and the TEMPO/PROB groups in force at a time, in kt, or null outside the TAF validity.",
  "app.js: hour chips Now/+1/+2/+3/+6 and a slider (#wrmTime) only in the large view; _roseSel.h (0 = Now) is reset each time the view opens. Up to 24 h, clamped to the last hour inside the TAF; base is the nearest whole hour.",
  "app.js: roseWind(useFc): only the large view (_drawRoseCanvas on windRoseBig, renderWindRoseModal) uses the forecast; the page roses, valHW/valXW, minimums, the runway selector and Dashboard lines keep the METAR.",
  "app.js: _roseNotes lists TEMPO/PROB groups with the gust crosswind on the selected runway (red over activeMinsProfile.maxXW) and a better-runway hint when another runway end has at least 2 kt more headwind; the title turns accent-coloured for a forecast hour.",
  "Large view: rose capped at 45% of the screen height and the view opens scrolled to the top, so the hour controls stay in view on short phones.",
  "styles.css: .rt-chip / .rt-slider; the slider draws its own track in var(--border) and thumb in var(--accent) so it stays dark and red in cockpit mode (the native track was white).",
  "Help: Wind Rose entry describes the forecast hours. Tests: smoke test for no controls on the page, chips, +1h / +6h winds, gust row and TEMPO note in red, better-runway hint, the page keeping the METAR, clamp at the TAF end, reopening at Now and the no-TAF state.",
  "An earlier build of 5.48.0 on the dev branch put the hour controls under the rose on the page; moved into the large view before release to keep the page uncluttered."
 ],
 "stats": null
},
{
 "v": "5.47.0",
 "title": "Runway Wind on the Dashboard",
 "date": "2026-12-11",
 "sha": "ca86a9a",
 "prev": "a58249b",
 "summary": "v5.47.0: each Dashboard card shows the likely runway with its crosswind and headwind or tailwind, beside a shorter Forecast button",
 "commits": 3,
 "items": [
  {
   "icon": "🛬",
   "title": "Runway wind on Dashboard cards",
   "desc": "Next to the Forecast button, every airport card now shows a runway and its wind, for example RWY 22L/R · XW 0 · TW 5. It uses your own preferred runway for that airport if you set one, then the airport's preferred runway (while the tailwind is 5 kt or less), then the runway with the most headwind. A bar on the left turns green, amber or red against your crosswind limit. It takes no extra space and no extra data."
  }
 ],
 "notes": [
  "app.js: _dashRwyInfo picks the runway from the station data the Dashboard already fetches (cached.stationRunways / stationMagVar, now kept by fetchMultiAirportData and the local-cache hydrate): efb_pref_rwy_<ICAO> always (as the METAR tab), else rwyPick (Likely-runway rule: admin AIP preferred runway while tailwind ≤ 5 kt and crosswind ≤ 15 kt, else most headwind). Headings from this airport's runways (true − variation when within 15° of the ident, else ident × 10); parallels as one direction (22L/R).",
  "app.js: _dashRwyLineHTML: RWY · XW (steady, G for gusts, ▲ over the limit) · HW or TW (red), PREF / MY PREF tag; CALM and VRB lines; bar state from the peak crosswind against activeMinsProfile.maxXW (within, within 3 kt, over; grey with no limit). _dashTafRowHTML puts it beside a short Forecast button (📋 Forecast / 📋 Hide); the forecast opens below at full width. No runway data → the old full-width button.",
  "Refresh in place: updateMinsDisplay and applyPrefRunways call _dashRefreshRwyLines, so a limit or admin preferred runways that load after the cards still apply.",
  "styles.css: .rl-row / .rl-line / .rl-tag; under 360 px the RWY word and the tag drop so the crosswind is never cut.",
  "Help: Dashboard Card Style entry describes the runway line and says it is an estimate, not the runway in use.",
  "Tests: smoke test for within / near / over, gust crosswind, admin preferred runway kept with a 4 kt tailwind, your preferred runway with a 10 kt tailwind, limit loaded later, the button and the forecast opening below at full width, both card styles at 390 and 320 px, one station request per airport. The WINDS re-render test allows the scroll clamp when the table loses a column at the top of the hour (the a58249b CI failure came at 06:00:00Z).",
  "An earlier build of 5.47.0 on the dev branch drew a mini wind rose on each card; replaced by this line before release because the rose took too much room."
 ],
 "stats": null
},
{
 "v": "5.46.1",
 "title": "Tidier Top Bar and Switches",
 "date": "2026-12-11",
 "sha": "a58249b",
 "prev": "c03795a",
 "summary": "v5.46.1: the search box works on the smallest phones, settings switches keep their size, and repeated weather warnings show their day",
 "commits": 2,
 "items": [
  {
   "icon": "🔍",
   "title": "Search box on small phones",
   "desc": "On the smallest phones the search box at the top was squeezed to almost nothing, so you could not see the airport code you typed. The top bar is now tighter on phones and the search box always has room. The refresh and charts buttons keep their size too."
  },
  {
   "icon": "🔘",
   "title": "Settings switches keep their size",
   "desc": "The new Crosswind limit arcs switch in Settings → Weather was squashed by its long description, most visibly on a computer. Every switch is now full size."
  },
  {
   "icon": "⚠️",
   "title": "Official warnings show the day",
   "desc": "Some warnings come as one alert per night, such as a two-night Cold Weather Advisory at San Francisco. They looked like the same warning listed twice. The times now include the day, for example from Sat 07:00Z until Sat 17:00Z."
  }
 ],
 "notes": [
  "styles.css: .toggle-switch flex-shrink: 0 (the arcs switch was 33 px wide at 1280 px and 17 px at 390 px beside its long description).",
  "styles.css: top bar: .search-wrapper flex: 1 1 0 / min-width: 0 and the icon buttons and badges flex-shrink: 0, so only the search box gives up room (it was 2 px at 320 px and the charts button 24 px at 390 px). Under 430 px: gap 5 px, 34 px icon buttons, smaller badge padding and text.",
  "index.html: Settings → Help & app: #aeroDefaultMode select flex-shrink: 0 (130 px, was 107 px at 320 px).",
  "core.js: _owWhen() gives official warning times with the day name (fmtDay + fmtHM) on the Info card and in the pop-up. The NWS issues a multi-night advisory as separate alerts (separate VTEC events) with the same clock times.",
  "Tests: smoke checks every Settings → Weather switch is 48 px at 1280 and 390 px, a two-night warning renders Sat / Sun rows, the search field is at least 40 px at 320 px with MVFR showing, and the top-bar buttons are 34 px under 430 px and 40 px above; existing warning tests accept the day name."
 ],
 "stats": null
},
{
 "v": "5.46.0",
 "title": "Crosswind Limit Arcs",
 "date": "2026-12-11",
 "sha": "c03795a",
 "prev": "57d0978",
 "summary": "v5.46.0: optional red arcs on the wind rose show which wind directions would put you over your crosswind limit",
 "commits": 1,
 "items": [
  {
   "icon": "🔴",
   "title": "Crosswind limit arcs (optional)",
   "desc": "Turn on Settings → Weather → Crosswind limit arcs to paint red, around the wind rose, every wind direction that would put the crosswind in gusts over your limit on the selected runway. If the wind marker sits in a red arc, you are over your limit. Off unless you turn it on."
  }
 ],
 "notes": [
  "Settings → Weather: #toggleRoseArcs (efb_rose_arcs, JSON boolean, default false, in SYNC_KEYS so it follows Cloud Backup); toggleRoseArcs() saves and redraws both roses and the large view; checkRoseArcsEnabled() sets the switch at start-up.",
  "app.js _drawRoseCanvas passes arcs: _roseArcsOn() to WindRose2.draw (the arcs code shipped in 5.45.0 behind arcs: false). Arcs need a selected runway, a numeric wind, a crosswind limit and a peak wind above it.",
  "Help: Wind Rose entry mentions the switch.",
  "Tests: smoke checks the switch is off by default, saves true, is a synced key, lives on the Weather settings page, and that red arc pixels appear only when on."
 ],
 "stats": null
},
{
 "v": "5.45.4",
 "title": "Wind Rose Fits Every Screen",
 "date": "2026-12-11",
 "sha": "57d0978",
 "prev": "782d188",
 "summary": "v5.45.4: a bigger wind rose on iPad in portrait, and a tidy runway panel on small phones",
 "commits": 1,
 "items": [
  {
   "icon": "📱",
   "title": "Bigger on iPad in portrait",
   "desc": "The wind rose now grows to its larger size from 768 px wide, so an iPad held upright gets the bigger rose too."
  },
  {
   "icon": "🔍",
   "title": "Fits small phones",
   "desc": "On 320 px phones such as the first iPhone SE, the rose is a little smaller and the runway, headwind and crosswind text stays on one line."
  }
 ],
 "notes": [
  "styles.css: #windRose/#windRose2 188 px from min-width 768px (was 820, which missed the 810 px iPad); below 360px the rose is 124 px and the wind-controls label and stat rows use smaller nowrap text.",
  "Tests: smoke checks 124 px with single-line label and rows at 320 px, and 188 / 188 / 156 / 156 px at 810 / 768 / 767 / 390 px."
 ],
 "stats": null
},
{
 "v": "5.45.3",
 "title": "Tidier Wind Labels",
 "date": "2026-12-11",
 "sha": "782d188",
 "prev": "33f5be2",
 "summary": "v5.45.3: wind rose labels keep clear of the runway and the wind arrow",
 "commits": 1,
 "items": [
  {
   "icon": "🏷️",
   "title": "Clearer headwind and crosswind labels",
   "desc": "On the wind rose the small headwind and crosswind labels no longer sit on the runway or the wind arrow, even in light wind."
  },
  {
   "icon": "🧭",
   "title": "Magnetic card explained",
   "desc": "Help now says the wind rose card is magnetic, like the runway numbers, so the arrow can sit a few degrees off the METAR's true wind direction."
  }
 ],
 "notes": [
  "app.js WindRose2 number pills: each label tries spots around its leg (rings of 16 angles out to 34 px at 160 px scale) and takes the nearest one that overlaps nothing drawn (runway, wind arrow, both legs, tail dot, gust tail, the other label) and stays on the inner disc.",
  "index.html help: Wind Rose entry says the card is magnetic.",
  "Tests: smoke draws six wind/runway cases at phone and large-view size with no page errors and checks the labels stay off the runway."
 ],
 "stats": null
},
{
 "v": "5.45.2",
 "title": "Stay Signed In on Busy Wi-Fi",
 "date": "2026-12-11",
 "sha": "33f5be2",
 "prev": "fc9f629",
 "summary": "v5.45.2: a busy shared network no longer logs you out at launch",
 "commits": 1,
 "items": [
  {
   "icon": "📶",
   "title": "Stay signed in on busy Wi-Fi",
   "desc": "On a crowded network (airport, hotel, flight school) the app no longer forgets your access code when the server is briefly busy at launch. It opens with your saved code and checks again next time."
  },
  {
   "icon": "⏳",
   "title": "Clearer message when entering a code",
   "desc": "If too many codes are tried from the same network, the access screen now says to wait a few minutes instead of calling your code invalid."
  }
 ],
 "notes": [
  "core.js checkAccessGate: the stored code is forgotten only on 403, 400 or a 2xx with valid === false; a 429 (validate rate limit per IP) or 5xx keeps it and the app loads as offline.",
  "core.js submitAccessCode: a 429 shows a wait message and keeps the typed code instead of 'Invalid access code'.",
  "Tests: smoke checks validate 429 and 500 keep the code, 403 forgets it and shows the access screen, and the gate's 429 message."
 ],
 "stats": null
},
{
 "v": "5.45.1",
 "title": "Wind Rose Help",
 "date": "2026-12-10",
 "sha": "fc9f629",
 "prev": "fe448d5",
 "summary": "v5.45.1: the Help guide explains how to read the new wind rose",
 "commits": 1,
 "items": [
  {
   "icon": "📖",
   "title": "Wind rose explained in Help",
   "desc": "Help → METAR Tab → Wind Rose now walks through the arrow, the gust tail, the headwind and crosswind legs, and the large view you get by tapping the rose."
  }
 ],
 "notes": [
  "index.html: help text for the Wind Rose rewritten for the 5.45.0 renderer (arrow, gust tail, variable sector, H/L labels, crosswind leg red when the gust crosswind exceeds the Personal Minimums limit, tap for the large view).",
  "README: ACCESS_MISS_HOURLY_LIMIT added to the environment variable table (added in 5.44.2)."
 ],
 "stats": null
},
{
 "v": "5.45.0",
 "title": "A Sharper Wind Rose",
 "date": "2026-12-10",
 "sha": "fe448d5",
 "prev": "8836344",
 "summary": "v5.45.0: the wind rose is redrawn sharp and detailed, with the wind split into headwind and crosswind",
 "commits": 2,
 "items": [
  {
   "icon": "🧭",
   "title": "Sharper and bigger",
   "desc": "The wind rose is crisp on every screen and a little larger on tablets and desktops."
  },
  {
   "icon": "🛬",
   "title": "A proper compass card",
   "desc": "5° tick marks, runway numbers at both ends, and the variable wind sector when the METAR reports one."
  },
  {
   "icon": "💨",
   "title": "Headwind and crosswind at a glance",
   "desc": "The wind is split into headwind or tailwind and crosswind arrows with their values on the runway. Crosswind turns red when the gusts pass your limit. Tap the rose to open a large view."
  }
 ],
 "notes": [
  "app.js section 17: WindRose2.draw(canvas, o) (canvas 2D, devicePixelRatio-scaled, clamped 1-3; canvas.width = round(css px * dpr)); option arcs (default false) gates the crosswind-limit warning arcs. drawWindRose keeps the HW/XW text, colours and checkMins(); drawing goes through _drawRoseCanvas (size from the rendered CSS width, computed style when hidden, fallback 156; palette from the active theme's CSS variables with hex fallbacks; variable wind dddVddd parsed from lastMetarObj.raw before RMK; opposite runway end from stationData.runways; maxXW from activeMinsProfile).",
  "styles.css: #windRose/#windRose2 sizes by breakpoint (156 px, 148 below 380 px, 188 at 820, 208 at 1100, 224 at 1400) replace the old !important sizes; zoom-in cursor.",
  "index.html: canvases lose their fixed size, gain role=img, aria-label, tabindex; new #windRoseModal (reuses .modal-overlay / .info-card) with #windRoseBig and rows for wind, runway, headwind, crosswind, crosswind in gusts, your limit. Closes on backdrop, Close, Esc.",
  "Redraw on theme change (setTheme), window resize / orientationchange (150 ms debounce) and with the modal open. core.js clears the canvases with an identity transform when wind is unknown.",
  "Tests: smoke checks DPR-scaled canvas size, drawn pixels, HW/XW text, the large view, VRB, calm, the Cockpit theme and zero page errors."
 ],
 "stats": null
},
{
 "v": "5.44.2",
 "title": "Smoother Start on Public Wi-Fi",
 "date": "2026-12-10",
 "sha": "8836344",
 "prev": "5e5e80d",
 "summary": "v5.44.2: the app no longer hangs on the launch screen on Wi-Fi with a sign-in page",
 "commits": 1,
 "items": [
  {
   "icon": "📶",
   "title": "No more stuck launch screen",
   "desc": "On hotel or airport Wi-Fi with a sign-in page, the app used to wait forever on the launch screen. It now gives up after a few seconds and opens with your saved data."
  },
  {
   "icon": "🔒",
   "title": "Better protection for access codes",
   "desc": "Repeated wrong access codes from the same network are now limited."
  }
 ],
 "notes": [
  "Startup: /api/status (app.js) and the launch-time access validate (core.js) use fetchWithTimeout(…, 6000); a timeout falls into the existing offline-tolerant paths. Splash watchdog: 15 s after DOMContentLoaded, dismissSplash() if the launch screen is still up.",
  "Data endpoints weather, atis, mos, obs-history, map-config: accessMissOverLimit(req) counts wrong access codes per IP per hour in efb:accessmiss:<ip>:<YYYY-MM-DD:HH> (TTL 2 h; separate from the validate budget; requests without a code are not counted; fails open). Over ACCESS_MISS_HOURLY_LIMIT (default 60) → 429 { error, access: 'invalid' }.",
  "core.js _secureFetchOnce: a 429 whose body has access:'invalid' is handled like 403 (forget code, show the access screen), not as the usage quota.",
  "Tests: api counter test; smoke: hung status/access still clears the splash; 429 access:'invalid' shows the access screen, plain 429 keeps the code."
 ],
 "stats": null
},
{
 "v": "5.44.1",
 "title": "Steadier Settings Pages",
 "date": "2026-12-10",
 "sha": "5e5e80d",
 "prev": "b7d16c9",
 "summary": "v5.44.1: swiping inside a Settings page no longer jumps to another tab",
 "commits": 1,
 "items": [
  {
   "icon": "👆",
   "title": "No more accidental tab jumps in Settings",
   "desc": "Inside a Settings page, a sideways swipe no longer jumps to TOOLS or HELP. Swipe right to go back to the Settings list; swipe left does nothing."
  }
 ],
 "notes": [
  "app.js swipe navigation (touchend): while #tab-settings has a sub-page open (_setPage), a horizontal swipe never calls setTab; dx > 0 calls closeSettingsPage() (same as the ‹ Settings button, keeps the history entry in step), dx < 0 is ignored. The Settings list itself still swipes between tabs.",
  "Smoke test: synthetic touch swipes on a Settings page (left = stays, right = back to the list) and on the list (left = HELP)."
 ],
 "stats": null
},
{
 "v": "5.44.0",
 "title": "Settings, Reorganised",
 "date": "2026-12-10",
 "sha": "b7d16c9",
 "prev": "4f9af8d",
 "summary": "v5.44.0: Settings is now a short menu of six groups, each opening its own page",
 "commits": 4,
 "items": [
  {
   "icon": "⚙️",
   "title": "Settings is now a short menu",
   "desc": "Instead of one long page, Settings is a list of six groups: Airports, Weather & units, Look & feel, Dashboard, Account & backup, and Help & app."
  },
  {
   "icon": "👀",
   "title": "Current values at a glance",
   "desc": "Each group shows what it is set to right now (your default airport, your units, your theme, and so on), so you often do not need to open it."
  },
  {
   "icon": "👆",
   "title": "Tap a group to open it",
   "desc": "A group slides in with a ‹ Settings button to go back. The phone's Back button works too."
  },
  {
   "icon": "🧭",
   "title": "Easier first-time setup",
   "desc": "On first launch, the \"Let's Get Set Up\" card now takes you straight to the right setting and highlights it."
  },
  {
   "icon": "🔎",
   "title": "Search the Help guide",
   "desc": "The HELP tab now has a search box. Type a word like backup code or crosswind to see only the answers that mention it."
  }
 ],
 "notes": [
  "index.html #tab-settings: controls moved (ids and handlers unchanged) into a home list (.set-home, six button rows with icon tile, summary, chevron) and six sub-pages (.set-page#setPage-airports|weather|look|dashboard|account|help); the empty 'Startup Preferences' heading is removed; the Admin Console link is hidden unless window._isAdminSession is true when the Help page opens.",
  "app.js: openSettingsPage(id, focusEl) switches to the Settings tab and opens a page (finds the page from focusEl when id is empty, opens a <details> fold, scrolls to it); closeSettingsPage(); renderSettingsHome() recomputes the grey summaries each time the list is shown; setTab('settings') from the tab bar or a swipe resets to the list.",
  "history: opening a page does history.pushState({setPage}); popstate without setPage closes the page (the app used no history entries before). Leaving the Settings tab with a page open closes it and drops its entry.",
  "deep links rewired to openSettingsPage: the Units buttons, the seasonal theme note buttons, onboarding / What's New shortcuts (closeOnboardingAndGo).",
  "core.js setReportReplies mirrors the unread count onto the Help & app row; styles.css: .set-* menu styles incl. Cockpit Night and the other themes; the slide is off with Reduce Motion.",
  "help text and toasts now name the new paths (Settings → Look & feel → App Theme, and so on). Version 5.44.0 everywhere.",
  "first run fix (bug since 4.x): closeOnboardingAndGo now also dismisses #welcomeOverlay (z 500, it covered the Settings page the card opened); a hidden toggle checkbox target rings its .toggle-slider instead; Welcome Skip text contrast raised to #8e8e93. Smoke test added.",
  "Help search: index.html #helpSearchBar (#helpSearch, #helpSearchClear, #helpSearchStatus aria-live); app.js filterHelp(q) (120 ms debounce, every word must appear in a .help-item's question+answer, favourite/favorite and colour/color interchangeable, section-title match shows the whole section, What's New hidden while searching, hits wrapped in mark.help-hit via TreeWalker, Esc / × clear); the bar is position:sticky inside #content-scroll; smoke test 'help search' added."
 ],
 "stats": null
},
{
 "v": "5.43.0",
 "title": "Theme Update",
 "date": "2026-12-10",
 "sha": "4f9af8d",
 "prev": "e114a39",
 "summary": "v5.43.0: theme update",
 "commits": 1,
 "items": [
  {
   "icon": "🎨",
   "title": "Theme update",
   "desc": "Updates to the app themes."
  }
 ],
 "notes": [
  "theme engine: new seasonal theme with its own effects and a one-time season switch (new flag key, synced); effects are off with Reduce Motion; flight-category colours unchanged.",
  "live weather effects: paused while the new theme's own effects are on.",
  "version 5.43.0 everywhere the app version appears; theme lists (app, menu, admin console, preset allowlist) extended."
 ],
 "stats": null
},
{
 "v": "5.42.1",
 "title": "Your Theme Comes Back",
 "date": "2026-12-10",
 "sha": "e114a39",
 "prev": "aa38b90",
 "summary": "v5.42.1: when the admin turns a hidden theme back on, you get it back automatically",
 "commits": 1,
 "items": [
  {
   "icon": "🎨",
   "title": "Your theme comes back",
   "desc": "If your admin hid the theme you were using, the app moved you to Default. Now, when your admin turns that theme back on, the app switches you back to it with a short note, unless you picked a different theme in the meantime."
  },
  {
   "icon": "🎛",
   "title": "Admin: set a user's theme",
   "desc": "In the admin console, each user's 🎛 Settings panel can set their theme. Themes hidden for that user are now greyed out there, so the theme you send is one they can actually use."
  }
 ],
 "notes": [
  "app.js: applyThemeVisibility saves the hidden theme in localStorage efb_theme_hidden_from (device-local) before falling back to default; when that theme is no longer hidden and the current theme is still default it is restored (toast) and the key removed. setTheme(name, byUser): only a pick from Settings → App Theme (index.html onchange passes true) clears the key, so startup, sync and presets don't.",
  "core.js: entering / leaving admin preview in Settings also runs applyThemeVisibility, so hidden themes show '(hidden)' (or leave the menu) right away instead of after a reload.",
  "admin.html 🎛 Settings (per-user preset): the Theme field is built from ADMIN_THEMES (one list in the console) and themes hidden for that user (everyone's + their own, from preset_get's new hidden_themes) are greyed out '(hidden for this user)', so the admin can't send a theme the user would not get.",
  "tests/smoke.test.cjs: hidden-theme test extended (remember, restore on unhide, a user pick is not overridden); new static test that THEME_CLASSES, THEME_SWATCH_COLORS, the #themeSelect options and admin.html ADMIN_THEMES name the same themes."
 ],
 "stats": null
},
{
 "v": "5.42.0",
 "title": "Admin Controls Which Themes Users See",
 "date": "2026-12-10",
 "sha": "aa38b90",
 "prev": "79e1048",
 "summary": "v5.42.0: the admin can hide app themes for everyone or for one user, like hiding tools; a hidden theme falls back to Default",
 "commits": 1,
 "items": [
  {
   "icon": "🎨",
   "title": "Admin can turn themes off",
   "desc": "Your admin can now hide themes (for everyone or just for you). A hidden theme disappears from the Theme list in Settings, and if you were using it the app returns to Default with a short note. Default (Dark) is always available."
  }
 ],
 "notes": [
  "api/access.js: new admin action set_hidden_themes (permission 'visibility', logged) stores efb:config:hidden_themes (ids /^[a-z0-9_-]{1,30}$/, max 40, deduped, 'default' dropped). get_config returns hidden_themes merged with the user's own u.hidden_themes; control_state and user_detail return it; update accepts hidden_themes with the same validation.",
  "tools-extension.js fetchToolVisibility stores the list in window._hiddenThemes and localStorage efb_hidden_themes_last (offline fallback) before applyAdminPreset. app.js: themeHidden(), applyThemeVisibility() (hides options; admin sessions see them tagged '(hidden)'), setTheme falls back to default for a hidden theme, initTheme skips the Christmas season switch when hidden (flag not written), launch screen skips Christmas when hidden.",
  "admin.html: Theme visibility toggles in the Tools tab and per-user Themes in the usage drawer. Tests: api.test.mjs set_hidden_themes + per-user merge; smoke.test.cjs hidden saved theme falls back to default."
 ],
 "stats": null
},
{
 "v": "5.41.2",
 "title": "Tap SIGMET Areas Again",
 "date": "2026-12-10",
 "sha": "79e1048",
 "prev": "9f0bde5",
 "summary": "v5.41.2: tapping a SIGMET / G-AIRMET area on the dashboard map opens its details again after weather stations have been shown",
 "commits": 1,
 "items": [
  {
   "icon": "🗺️",
   "title": "SIGMET / AIRMET details open again",
   "desc": "Once weather-station dots had been shown on the dashboard map, tapping a SIGMET or G-AIRMET area did nothing. The area's details (validity, levels, cause, airports inside) open again. Tapping an airport pin or a station dot still opens that one."
  }
 ],
 "notes": [
  "app.js _mapLayersInit: the station canvas renderer (pane mapStn, z 450) sits above the hazard SVG pane (mapHaz, z 380) and, once added, covers the whole map, so taps never reached the area paths. The map click handler now opens _mapHazOpen(e.latlng) when the tap hit no layer (skips .leaflet-marker-icon / .leaflet-popup / path.leaflet-interactive targets and propagated events) and the hazard layer is on.",
  "Checked with real Leaflet 1.9.4 and live AWC data at 390 px: tap on an area with and without the station canvas (mouse and touch) opens one popup with 5 areas; an airport pin and a station dot inside an area open their own popups."
 ],
 "stats": null
},
{
 "v": "5.41.1",
 "title": "Health Check Fixes",
 "date": "2026-12-09",
 "sha": "9f0bde5",
 "prev": "18b2496",
 "summary": "v5.41.1: a full health check — weather decoding, TAF timing, wind and visibility honesty, airport and abbreviation data, help text, offline cache and server hardening",
 "commits": 1,
 "items": [
  {
   "icon": "🌬️",
   "title": "Honest wind",
   "desc": "Variable (VRB) or unreported wind now reads VRB or 'not reported' instead of 000°, and crosswind is marked 'not evaluated' rather than counted as met. If the airport's magnetic variation is unknown, a note says true wind was used."
  },
  {
   "icon": "📊",
   "title": "TAF timeline to scale",
   "desc": "The TAF bar is drawn to time, with TEMPO and PROB groups in their own band. After a BECMG change the forecast keeps the new conditions until the next period, and periods that leave out visibility or cloud carry the previous values."
  },
  {
   "icon": "👁️",
   "title": "Visibility and cloud",
   "desc": "10SM is no longer shown as P6SM, visibility below 5 SM rounds down to the quarter mile, CAVOK is shown only when the METAR says so, and a cloud layer without a height says 'height unknown'."
  },
  {
   "icon": "🧮",
   "title": "Tools and data",
   "desc": "Pressure and density altitude use the standard-atmosphere formula; a crosswind exactly at your limit reads GO; corrected airport codes (Taiwan, Japan and others) and abbreviation entries; help text updated to match the app."
  }
 ],
 "notes": [
  "core.js/app.js weather logic: tafCategoryAt/tafStateAt hold the last base state; currentWind.dir number|'VRB'|null; evaluateAgainstMins xwEvaluated; MAG VAR note; formatVisDisplay quarter-mile floor + fmtVisSMRepr; tafTypeLabel; meteoWxIcon; pressureAltitudeFt; time-linear TAF bar (narrow blocks get a short label, e.g. BC for BECMG, full name on hover); exact sunrise/sunset epochs in the sky strip; briefing/print use flat TAF fields; route summary follows the Times setting.",
  "UI: admin preset version synced (efb_preset_applied) so a second device does not re-apply it; world-clock cities not synced on a device that declined the backup prompt; warning pop-up waits for What's New / onboarding / welcome; deferred sync reload retried every 30 s; hidden tools kept offline (efb_hidden_tools_last); dead minXW/minCeil reads removed; pure 90° crosswind no longer reads TAILWIND 0.0.",
  "sw.js: /aircraft/list.js network-first (admin aircraft changes show without a release); /api/weather offline copies capped at 300 (search/near not stored).",
  "API: rate limit on hazards/metar_area/taf_history; AVWX rotation 3 tries / 8 s; NWS warning cache keyed by rounded position; MOS partial results cached 60 s only; check-frame DNS + private-range + port checks on every hop; ATIS 502 vs 404; AWOS unknown vs none; _meta no longer sent; api-stats key count and divide-by-zero; access update needs a name; preset ids up to 60 chars.",
  "Data: airport-db codes (RCNN TNN, RCFN TTT, RCCM CMJ, RCMT MFK, RCFG LZN, RCBS KNH, RJBE, RJFT, RJSK, ROMY, RORE, OOMS, SUMU), RJFK added, duplicates removed; metar-db merged rows split, meanings fixed, NSC/NCD/NOSIG/PROB30/FZRA/FZDZ/FZFG/MIFG/BCFG/VCTS/TSRA/SHRA added.",
  "Tests: api 63, smoke 87 (14 new)."
 ],
 "stats": null
},
{
 "v": "5.41.0",
 "title": "Map Wraps Around",
 "date": "2026-12-09",
 "sha": "18b2496",
 "prev": "20bb036",
 "summary": "v5.41.0: the dashboard map scrolls east or west round the world like an ordinary map; airports either side of the Pacific are shown across it",
 "commits": 1,
 "items": [
  {
   "icon": "🌏",
   "title": "Map wraps around",
   "desc": "Swipe the dashboard map either way and it keeps going round the world, for example from Taiwan east across the Pacific to the US. Your airports, SIGMET / AIRMET areas, weather stations, your location and the route line follow along."
  },
  {
   "icon": "🧭",
   "title": "Pacific dashboards",
   "desc": "A dashboard with airports on both sides of the Pacific (say Taipei and San Francisco) now opens across the Pacific instead of zoomed out over the whole world."
  }
 ],
 "notes": [
  "app.js map: maxBounds latitude only (±85, longitude ±1080) + worldCopyJump; on moveend _mapWrapAll moves each pin (marker._ll0) and the location dot to the world copy nearest the centre (_mapWrapLon), and redraws the route when its middle is in another copy.",
  "SIGMET / G-AIRMET polygons drawn shifted by _mapHazOff (whole turns, from the area's centre); in-view filter uses the shifted bounds; tap hit test already tried lon ±360.",
  "Station tiles: view longitudes past ±180 mapped to tile ids −180…176 (deduped, nearest first); dots drawn in the copy in view.",
  "_mapUnwrapPts cuts at the widest empty longitude gap, so fitBounds for RCTP + PHNL + KSFO spans 121°…238° (centre ~179°) rather than −122°…121°. Route legs made continuous across 180°.",
  "Checked with real Leaflet in a 390 px browser: Pacific fit; 6 swipes east from Taipei and 14 west all the way round with pins following; Fiji tiles either side of 180°; no page errors. tests: smoke (unwrap, copy choice, no centre)."
 ],
 "stats": null
},
{
 "v": "5.40.0",
 "title": "SIGMET & AIRMET Details",
 "date": "2026-12-09",
 "sha": "20bb036",
 "prev": "78935c2",
 "summary": "v5.40.0: tap a SIGMET or G-AIRMET area on the dashboard map for its full details; overlapping areas are all listed",
 "commits": 1,
 "items": [
  {
   "icon": "🗺️",
   "title": "SIGMET / AIRMET details",
   "desc": "Tap an area on the dashboard map to see its valid time and how long is left, levels, movement and trend, FIR, size, which of your airports are inside, and the original text. Where several areas overlap, all of them are listed; tap one to open it."
  }
 ],
 "notes": [
  "app.js: polygons open _mapHazOpen(latlng) instead of a fixed popup; _mapHazHits = every area valid at the slider time containing the point (ray casting on the drawn rings, holes, ±360° for rings across 180°), SIGMET and severe first, up to 12 as folded rows (title + 'until 10:33Z · SFC – FL180 · A1').",
  "Card: SIGMET valid from–to (+ duration, in force / starts in / ended), levels (feet; 0 = SFC; 'tops' for TS/TC), movement (STNR / dir+speed), trend (INTSF / WKN / NC), FIR name + id, issuing office, approx size and centre, dashboard airports inside, original text folded. G-AIRMET: snapshot time (+N h forecast), issued, levels (hundreds of feet, SFC / FZL), freezing level, 'due to' in words, product meaning (SIERRA / TANGO / ZULU). Times follow the Times setting.",
  "api/weather.js type=hazards: adds icao (issuing office), and for G-AIRMETs iss (issueTime), fc (forecast hour), tag. Field names checked against live aviationweather.gov data (2026-12-09).",
  "tests: API (new fields); smoke (overlap list and order, not-yet-valid area left out, 180° wrap, airports inside, G-AIRMET card, escaping). Checked with real Leaflet and live AWC data in a 390 px browser (9 overlapping US areas; one Brazil SIGMET)."
 ],
 "stats": null
},
{
 "v": "5.39.0",
 "title": "Warning Pop-up Switch",
 "date": "2026-12-09",
 "sha": "78935c2",
 "prev": "d4c9caf",
 "summary": "v5.39.0: Settings switch for the warning pop-ups, and the GO/NO-GO day marker now shows in half-hour time zones",
 "commits": 1,
 "items": [
  {
   "icon": "⚠️",
   "title": "Warning pop-ups on or off",
   "desc": "Settings → Warning pop-ups lets you turn off the one-time warning pop-up. Warnings still show on the Info page."
  },
  {
   "icon": "🚦",
   "title": "GO/NO-GO day marker",
   "desc": "In time zones with a half hour (India, Newfoundland and others), the GO/NO-GO strip now marks where the next day starts."
  }
 ],
 "notes": [
  "core.js: efb_warn_popup 'on' (default) / 'off'; owMaybePopup returns early when off (checked again before a delayed pop-up shows); warnings seen while off are not marked seen, so turning it back on shows them once. Settings fold #warnPopFold (renderWarnPopPicker / setWarnPopPref); synced across devices (SYNC_KEYS) and an admin preset (PRESET_KEYS, access.js PRESET_RULES, admin.html 'Times & warnings').",
  "app.js renderGoNoGo: day marker on the first slot whose local date differs from the previous slot (was: slot starting at exactly 00:00 local, which never happens in +05:30 / -03:30 zones because slots start on UTC hours).",
  "Verified: route planner converts an explicit '0330Z' to airport local (11:30 Taipei); Taiwan CWA county map checked against Wikipedia (all 19 codes agree).",
  "core.js _rwNextAircraft: records the drawn id so a reshuffled deck never starts with the aircraft just shown, even when drawn outside runwayMovement (fixes a 1-in-n flaky Rush test on WebKit CI).",
  "tests: smoke (switch off: no pop-up, Info card still lists it, not marked seen; back on: pops up; day marker in Asia/Kolkata, America/St_Johns, Asia/Taipei; route Z input); API preset accepts efb_warn_popup."
 ],
 "stats": null
},
{
 "v": "5.38.0",
 "title": "US & Taiwan Warnings",
 "date": "2026-12-09",
 "sha": "d4c9caf",
 "prev": "3a2bc50",
 "summary": "v5.38.0: official warnings for US airports (National Weather Service), the full text of Taiwan's warnings, and a one-time pop-up when an airport has a warning in force",
 "commits": 1,
 "items": [
  {
   "icon": "🇺🇸",
   "title": "US weather warnings",
   "desc": "US airports now show the National Weather Service watches, warnings and advisories in force at the airport, such as High Wind Warning or Dense Fog Advisory, with the full text. Severe ones are listed first."
  },
  {
   "icon": "🔔",
   "title": "Warning pop-up",
   "desc": "When you open an airport with an official warning in force, a pop-up shows it once, with View details to read the full text. You won't see the same warning again on this device; a new or reissued one pops up once."
  },
  {
   "icon": "📝",
   "title": "Taiwan warning text",
   "desc": "Taiwan warnings now include the Central Weather Administration's full wording. Tap a warning to read it."
  }
 ],
 "notes": [
  "api/obs-history.js ?warnings=1: US ICAO (Kxxx, Pxxx) → NWS api.weather.gov/alerts/active?status=actual&point=lat,lon (no key; User-Agent 'METAR-GO (metar-advanced.vercel.app)'); the app sends the airport lat/lon (3 decimals, validated; 400 without). Test messages, cancels and ended alerts dropped; Extreme / Severe first and labelled; text = headline — description (900 chars). Checked live (Flood Warning, Indiana).",
  "CWA W-C0033-002: full text per warning, matched by phenomenon and affected county (台/臺 alike); one fetch for all of Taiwan, Redis efb:cwa:texts 5 min; object-or-array shapes handled; a text failure keeps the warning list. Format from public projects using the API (not yet seen live here: needs the key).",
  "core.js: card for VH, RC and US airports; loadOfficialWarnings(icao, lat, lon).",
  "core.js: one-time pop-up (owMaybePopup / owShowPopup): warnings not yet seen on this device (efb_warn_seen, device-local, id = ICAO|title|issued, kept until the warning ends or 2 days); waits until the launch screen, access gate, first-run set-up and any other pop-up are gone (up to 5 min); OK / View details (Info tab, first warning opened). Up to 5 listed.",
  "tests: API (NWS URL + User-Agent, ordering, filters, times, bad lat/lon; CWA texts by county, shared cache, text failure); smoke (US card, UK hidden, position sent; pop-up waits for launch screen and first-run set-up, shown once, again when reissued, View details)."
 ],
 "stats": null
},
{
 "v": "5.37.0",
 "title": "Official Warnings",
 "date": "2026-12-09",
 "sha": "3a2bc50",
 "prev": "66013b2",
 "summary": "v5.37.0: official warnings on the airport page from the Hong Kong Observatory and Taiwan's Central Weather Administration",
 "commits": 1,
 "items": [
  {
   "icon": "⚠️",
   "title": "Official warnings",
   "desc": "Info → Official warnings shows the warnings in force from the national weather service: the Hong Kong Observatory (with the full text) and, for Taiwan airports, the Central Weather Administration's warnings for the airport's county."
  }
 ],
 "notes": [
  "api/obs-history.js ?icao=XXXX&warnings=1 (no new function file: the project is at its serverless-function count): VH → HKO open data warnsum + warningInfo (no key; cancelled dropped; first 3 lines of text); RC → CWA W-C0033-001 for the airport's county (CWA_API_KEY; zoneless times read as UTC+8; phenomena translated, original kept). Korea (KMA) left out by choice. Not configured → configured:false, no upstream call. Redis efb:offwarn:ICAO 5 min. Key errors → 502 'Key rejected', key never echoed.",
  "core.js: loadOfficialWarnings / renderOfficialWarnings; card #offWarnWrap above Publications, only for VH / RC; refetch after 5 min; times via fmtHM (Settings → Times); all text escaped.",
  "HKO checked live (Thunderstorm Warning in force during the test). CWA built from its published API spec; the key is set in Vercel, live check after release.",
  "tests: API (unsupported incl. Korea, no key, HKO + cache, CWA county URL + times, unmapped airport, key rejected); smoke card (HKO with escaped text, airport-local times, not switched on, none in force, unavailable, hidden for the US and Korea, no request for unsupported)."
 ],
 "stats": null
},
{
 "v": "5.36.0",
 "title": "Your Time Zone",
 "date": "2026-12-09",
 "sha": "66013b2",
 "prev": "b07b6ec",
 "summary": "v5.36.0: choose UTC, airport local or phone time for every time on screen; each time shows its zone",
 "commits": 1,
 "items": [
  {
   "icon": "🕑",
   "title": "Times in the zone you want",
   "desc": "Settings → Times: UTC (Z), the airport's local time (L) or your phone's time. METAR and TAF times, the 24H trend, likely runway, MOS, winds aloft, GO/NO-GO, the route planner and sunrise/sunset all follow it. Times you type are read in it too."
  },
  {
   "icon": "🧭",
   "title": "Clear labels",
   "desc": "Every time now carries its zone letter. GO/NO-GO and the likely-runway strip used your phone's time without saying so; they now follow the setting (UTC unless you change it). Shared and printed briefings stay in UTC."
  }
 ],
 "notes": [
  "core.js: efb_time_zone 'utc' (default) | 'airport' | 'device'; helpers tzEffective, tzParts, tzOffsetMin, fmtHM, fmtHH, fmtDay, fmtDMHM, tzMsFromMinutes (typed time → ms, DST-corrected), tzRefresh. Airport local uses Open-Meteo's IANA timezone (stationTzName, Intl.DateTimeFormat); offset fallback; UTC marked Z until loaded. Phone mode suffix = Intl short zone name.",
  "Settings → Times fold (#tzFold); header clock follows the setting, tap flips to UTC (or to airport local when the setting is UTC). Synced key (SYNC_KEYS) and admin preset (PRESET_KEYS, api/access.js PRESET_RULES, admin.html 🕑 Times).",
  "Converted: METAR obs time, map OBS line, TAF issued / axis / period detail / crosscheck, TAF track, 24H trend labels, winds-aloft grid + modal, MOS/LAMP (one label in the chosen zone), likely runway strip (was phone-local), GO/NO-GO (was phone-local; typed times now read in the chosen zone), route planner (was UTC), dashboard TAF issued, sunrise/sunset. Unchanged: shared/printed briefing (UTC), world clock, relative ages, last-refreshed stamps.",
  "tests: smoke 'display time zone' (UTC / Taipei / New York DST / fallback / typed time / route / GO-NO-GO next hour / phone mode); API preset accepts efb_time_zone and rejects unknown values; existing likely-runway and trend assertions now expect the Z suffix."
 ],
 "stats": null
},
{
 "v": "5.35.0",
 "title": "Official Weather Links",
 "date": "2026-12-09",
 "sha": "b07b6ec",
 "prev": "672d2a6",
 "summary": "v5.35.0: each airport page links to the country's official weather service next to its AIP",
 "commits": 1,
 "items": [
  {
   "icon": "🌦️",
   "title": "Official weather, one tap away",
   "desc": "Info → Publications, Charts & Weather now links to the national weather service for Taiwan, Japan, Hong Kong, Macau, Thailand, Singapore, the Philippines, Germany, France, Canada, Australia and the US (straight to the airport's METAR and TAF)."
  }
 ],
 "notes": [
  "core.js: WX_SERVICES by ICAO prefix (RC, RJ, RO, VH, VM, VT, WS, RP, ED, LF, C, Y) + wxServiceFor(icao); US/Pacific ICAO (Kxxx, Pxxx) → aviationweather.gov/data/metar/?ids=ICAO. Row after the AIP row (before the AIP web search); FAA rows + AWC row for the US.",
  "Landing pages only, each loaded in a Dec 2026 check. Left out because the site blocked or timed out on the check: Korea, Malaysia, Indonesia, UK, China, Vietnam, India, Netherlands, Italy, Turkey. Countries from Wikipedia's List of EVA Air destinations (24 countries, 73 airports; Prague and Palau not served).",
  "index.html: section renamed PUBLICATIONS, CHARTS & WEATHER; footnote 'some sites need a free sign-up'.",
  "tests: smoke checks the weather link host for 18 airports (none for the left-out countries), sign-in label for AEROWEB, row order."
 ],
 "stats": null
},
{
 "v": "5.34.0",
 "title": "Rush Hour",
 "date": "2026-12-09",
 "sha": "672d2a6",
 "prev": "0e61a0a",
 "summary": "v5.34.0: runway scene Rush level with a landing or takeoff about every 30 seconds; every aircraft appears once before any repeats",
 "commits": 1,
 "items": [
  {
   "icon": "🛫",
   "title": "Rush hour on the runway",
   "desc": "Settings → Visuals → Runway scene → How often now has Rush: a landing or takeoff starts about every 30 seconds."
  },
  {
   "icon": "🔀",
   "title": "More variety",
   "desc": "The runway scene now shows every aircraft in your selection once before any of them comes back, at every level."
  }
 ],
 "notes": [
  "core.js: activity 'rush' (RW_RUSH_S = 30): next movement scheduled after the previous one ends, so the wait is 30 s ±15 % minus the time since the last start (minimum 4 s gap). Calm 70–130 s and Busy 35–55 s unchanged.",
  "core.js: _rwPool / _rwNextAircraft: shuffled deck of the pool (all / favorites / my picks); reshuffled when empty or when the pool changes; never the same aircraft twice in a row.",
  "admin.html + api/access.js: user preset efb_runway accepts 'rush' (option 'Rush (~30 s)').",
  "tests: smoke Rush (first gap 25.5–34.5 s, gap after a 12 s flight ≤ 22.5 s, deck covers the pool twice with no back-to-back repeats). Checked at 375 px: the five How often buttons fit without overflow."
 ],
 "stats": null
},
{
 "v": "5.33.0",
 "title": "More Admins",
 "date": "2026-12-09",
 "sha": "0e61a0a",
 "prev": "9cff728",
 "summary": "v5.33.0: the owner can add admins with their own name, password and permissions; every change they make is logged",
 "commits": 1,
 "items": [
  {
   "icon": "🔑",
   "title": "Shared admin work",
   "desc": "The app owner can now give colleagues their own admin login for just the parts they look after, such as reports or preferred runways."
  }
 ],
 "notes": [
  "api/access.js + api/api-stats.js: authAdmin — no name = owner (API_ADMIN_PASSWORD, unchanged); with admin_name = named admin from Redis efb:admins (scrypt N=16384 r=8 p=1, 16-byte random salt, 32-byte hash, timingSafeEqual; unknown names hashed too). Disabled admins and Redis read errors fail closed. Same 10-per-hour per-IP lockout for any failed login.",
  "Permissions: codes, presets, stats, visibility, aircraft, runways, control, reports (ACTION_PERM map; actions not listed = owner only, 403). whoami (any admin), admin_list / admin_create / admin_update (permissions, disable, new password) / admin_delete (owner only, max 50 admins, names 2–30 characters, case-insensitive, 'owner' reserved, passwords 12–200). Activity log efb:admin:log (last 300; who, action, target; never passwords); last login efb:admins:seen:<name>.",
  "admin.html: optional Name on the login screen; login checks whoami, then shows only the tabs the permissions allow and opens the first one; 'Signed in as …' line; 🔑 Admins tab for the owner (add with a generated password shown once, permission checkboxes, save, new password, disable / enable, delete, last login, activity log). Every request sends admin_name.",
  "tests: API (owner unchanged, validation, login by name, wrong / unknown / owner password with a name, permission matrix incl. api-stats, permission change on the next request, log, disable, password reset, delete, owner env unset, lockout); smoke (named admin sees only Reports; owner adds with a generated password, sets permissions, deletes, sees the log). Admin test mocks answer whoami."
 ],
 "stats": null
},
{
 "v": "5.32.1",
 "title": "ANA Fleet",
 "date": "2026-12-09",
 "sha": "9cff728",
 "prev": "6118604",
 "summary": "v5.32.1: 17 ANA aircraft, including the A380 Flying Honu trio, the Pokémon and Chiikawa jets and ANA Cargo, for the startup screen and runway scene",
 "commits": 1,
 "items": [
  {
   "icon": "✈️",
   "title": "ANA joins the fleet",
   "desc": "17 ANA aircraft are now in Settings → Visuals → Startup Aircraft and the runway scene: the 787, 777, 767, 737 and A320neo, all three A380 Flying Honu, the Pikachu, green Pokémon, Chiikawa and Furusato jets, Star Alliance and ANA Cargo."
  }
 ],
 "notes": [
  "public/aircraft/ana/: 17 PNGs uploaded on GitHub (commit c1a5a9e on main, merged into the dev branch); launch (640×213, WebP q82, 14–24 KB) and thumb (320×107, q80, 6–9 KB) made with the admin page's fit (transparent edges trimmed, 98 % × 96 %, centred). All noses already pointed right.",
  "list.js: 17 ana-* entries, airline 'ANA' (liveries listed like EVA's, not as Special; the default shuffle airline is still EVA Air). Freighters: 767-300F and 777F with livery 'Cargo' / 'Cargo Blue Jay'."
 ],
 "stats": null
},
{
 "v": "5.32.0",
 "title": "Likely Runway",
 "date": "2026-12-09",
 "sha": "6118604",
 "prev": "66838cc",
 "summary": "v5.32.0: the METAR wind card suggests the likely runway now and over the next 24 h, with a flag when a runway change is likely",
 "commits": 1,
 "items": [
  {
   "icon": "🛬",
   "title": "Likely runway",
   "desc": "Under the wind rose you now see which runway is likely in use, why, and a 24-hour strip from the TAF that warns when a runway change is likely. In calm wind it uses the airport's preferred runway or the one used most in the last week. For situational awareness only: ATC assigns the runway."
  }
 ],
 "notes": [
  "core.js: rwyGroups (parallels as one direction), rwyPick (most headwind; the admin's preferred runway kept while tailwind ≤ 5 kt and crosswind ≤ 15 kt, gusts included; calm < 3 kt or VRB < 6 kt), rwyMostUsed (7 days, calm hours left out, ≥ 12 windy hours), atisRunways (LDG / DEP runways from D-ATIS text; sentences with CLSD, TWY, NOTAM, WIP … skipped), renderLikelyRunway on #likelyRwy (METAR tab) and #likelyRwy2 (Weather → METAR). Strip: tafStateAt per hour, 24 h from the current hour; change flag = first hour where another direction holds ≥ 2 h and the current one would have > 5 kt tailwind.",
  "D-ATIS (US airports only, /api/atis) is fetched once per airport, cached 10 min; 7-day winds only when calm wind needs them and no preferred runway is set (cached 6 h). Rendered from renderRunwaysComplex and after the TAF loads.",
  "api/obs-history.js: ?span=7d → { winds: [[ms, dir, kt]] } from AWC hours=168 (about 360 rows), Redis efb:wind7d:ICAO 6 h. api/access.js: get_config returns pref_runways; admin action set_pref_runways ({ICAO: {rwy, note}}, max 500, runway 01–36 + L/R/C, note ≤ 80). admin.html: 🛬 Runways tab. Device-local copy efb_pref_runways_admin.",
  "Wind thresholds (5 kt tailwind / 15 kt crosswind for keeping a preferred runway) follow common noise-abatement runway-selection practice; not verified against each airport's AIP.",
  "tests: API (span=7d mapping + cache, set_pref_runways validation); smoke (wind pick, preferred runway rules, calm → preferred / 7-day, ATIS parsing, 24 h strip + change flag, Weather tab copy, one ATIS / 7-day fetch; admin Runways add / validate / remove)."
 ],
 "stats": null
},
{
 "v": "5.31.0",
 "title": "Token Renewal Reminder",
 "date": "2026-12-09",
 "sha": "66838cc",
 "prev": "7c7e61c",
 "summary": "v5.31.0: the admin console reminds the admin before the GitHub token for aircraft uploads expires, with the renewal steps",
 "commits": 1,
 "items": [
  {
   "icon": "🔑",
   "title": "Aircraft uploads keep working",
   "desc": "The admin console now warns two weeks before the key it uses to save new aircraft runs out, so new aircraft keep arriving without a gap."
  }
 ],
 "notes": [
  "api/access.js: aircraft_status also calls GET /repos/{repo} with the token and returns token_ok, token_error (401 = expired or revoked) and token_expires from GitHub's GitHub-Authentication-Token-Expiration header (\"YYYY-MM-DD HH:MM:SS UTC\" or with a ±hhmm offset; unreadable = null). New admin action set_token_expiry (YYYY-MM-DD, '' clears) stores a typed-in date in efb:config:aircraft_token_expires for when GitHub reports none. The token is never returned.",
  "admin.html: banner above the tabs after login: amber from 14 days before (Remind me tomorrow = 24 h snooze in localStorage efb_admin_tok_snooze), red from 3 days, once expired or when GitHub rejects the token (no snooze), with the three renewal steps (regenerate on GitHub, paste into AIRCRAFT_GITHUB_TOKEN in Vercel, redeploy). ✈️ Aircraft shows the expiry date and its source, and a date field when GitHub reports none.",
  "public/aircraft/ana/: folder for the upcoming ANA aircraft (README with naming and upload steps).",
  "tests: API (header formats, typed-in date, validation, rejected token, admin only); smoke (amber + snooze, red, rejected, 40 days = no banner, typed-in date). The GO/NO-GO smoke check no longer fails between 00:00 and 04:00 local time."
 ],
 "stats": null
},
{
 "v": "5.30.0",
 "title": "Aircraft Uploads from the Admin Console",
 "date": "2026-12-09",
 "sha": "7c7e61c",
 "prev": "c35e15b",
 "summary": "v5.30.0: the admin console adds aircraft from a PNG upload and deletes aircraft, saved to GitHub in one commit each and live after the Vercel deploy",
 "commits": 1,
 "items": [
  {
   "icon": "✈️",
   "title": "New aircraft arrive faster",
   "desc": "The admin can now add new aircraft and liveries straight from the admin console, and remove old ones. They appear in Startup Aircraft and the runway scene a couple of minutes later."
  }
 ],
 "notes": [
  "api/access.js: admin actions aircraft_status, aircraft_add, aircraft_delete. GitHub Git Data API with AIRCRAFT_GITHUB_TOKEN (optional AIRCRAFT_GITHUB_BRANCH, default main; AIRCRAFT_GITHUB_REPO): blobs for PNG + launch/thumb WebP, one tree with the new list.js (line inserted before the end of LAUNCH_AIRCRAFT), one commit, fast-forward ref update (one retry if main moved). Delete removes the list.js line plus the PNG/WebP files that exist. Only public/aircraft/ paths; ids/folders/file names slugs; text fields letters, digits, spaces and . , & ( ) / + - (no quotes, so list.js stays valid); PNG signature and ≥ 640 px width, WebP RIFF/WEBP header, size caps 2.5 MB / 150 KB / 60 KB; last aircraft can't be deleted; 'start hidden' adds the id to efb:config:hidden_aircraft, delete removes it. Token never returned.",
  "admin.html: ✈️ Aircraft → Add or delete aircraft: PNG picker, trims transparent edges and fits 640×213 / 320×107 (halving downscale, WebP q0.82 / q0.80) in the browser, Flip, preview, size and transparency hints, suggested folder / file name / id (id prefix from the airline's existing ids), Start hidden; 🗑 delete buttons behind a checkbox with a confirm dialog; set-up note when the token is missing.",
  "README.md / public/aircraft/README.md: set-up (fine-grained token, Contents read and write) and how to add / delete; commits land on main, so a release merges main into the dev branch first.",
  "tests: API against an in-memory fake GitHub (status, admin only, validation before any GitHub call, one commit with only public/aircraft/ paths, list.js still valid JS, race retry, duplicates, delete + hidden flag, last aircraft kept, bad token); smoke: admin add (real PNG → WebP in the browser, flip, auto names) and delete requests."
 ],
 "stats": null
},
{
 "v": "5.29.0",
 "title": "Better or Worse at a Glance",
 "date": "2026-12-08",
 "sha": "c35e15b",
 "prev": "0efed5e",
 "summary": "v5.29.0: better / worse arrows in the METAR key row (against the METAR about 1 h before, from the real METAR history), and an Aircraft tab in the admin console to show or hide aircraft for every user",
 "commits": 1,
 "items": [
  {
   "icon": "↗️",
   "title": "Better or worse at a glance",
   "desc": "The key numbers under the raw METAR (wind, visibility, ceiling, altimeter) now show a green ↗ when they are better and a red ↘ when they are worse than the METAR about an hour before. No need to open Decoded view. It now works on the first visit too: the app compares with the airport's real METAR history instead of only the reports this device saw."
  },
  {
   "icon": "🚦",
   "title": "GO / NO-GO fixes",
   "desc": "A departure time earlier than now is now taken as tomorrow (it used to say the window was outside the TAF). A window on another day shows the weekday, visibility reasons are rounded (1.86 SM instead of 1.8641182…), and a cloud layer reported without a height (BKN///) no longer hides the ceiling below your minimums check."
  },
  {
   "icon": "✈️",
   "title": "Aircraft list managed by the admin",
   "desc": "New in the Special group: Lufthansa's 787-9 in its 100 Years livery. The admin can now hide or show aircraft for everyone. Hidden aircraft leave the Startup Aircraft picker, the shuffles and the runway scene. If you had picked one, the app uses your other picks or the first aircraft shown."
  }
 ],
 "notes": [
  "core.js: metarTrend() compares with the METAR 45–80 min (else 160–200 min) before the current report time from obsHistory (/api/obs-history, now tied to its airport via obsHistoryIcao), falling back to the device history (analyzeTrend). _trendOf keeps the old thresholds (ceiling 500 ft, visibility 1 SM, wind 5 kt, pressure 2 hPa). renderMetarKeyRow adds .mk-tr arrows (steady = none, title 'Better/Worse than 1 h ago'); the decoded-card badges use the same source; repainted when the history arrives. analyzeTrend: a 0 kt wind is no longer treated as missing.",
  "api/access.js: get_config returns hidden_aircraft (efb:config:hidden_aircraft); admin action set_hidden_aircraft (array of list.js ids, max 500, validated, de-duplicated; replaces the list).",
  "index.html: window.applyHiddenAircraft filters window.LAUNCH_AIRCRAFT (full list kept in LAUNCH_AIRCRAFT_ALL, never empty) from efb_hidden_aircraft before the launch image is chosen. core.js applyAdminHiddenAircraft (called from fetchToolVisibility) saves the list on the device and re-renders the startup and runway pickers.",
  "admin.html: ✈️ Aircraft tab: thumbnails by airline / Special, tap to hide or show, filter, Show all, Undo changes, Save (at least one aircraft stays shown); DEFAULT marks the first shown aircraft.",
  "tests: API (admin only, validation, get_config), smoke (picker, runway list and next launch skip hidden aircraft; admin tab saves; key-row arrows, other airport's history ignored).",
  "aircraft: Lufthansa 787-9 '100 Years' (dlh-787-100, special) added: PNG uploaded on main (d07022e), renamed to lowercase, launch 640×213 / thumb 320×107 WebP (Pillow LANCZOS, q82/q80).",
  "aircraft: U.S. Navy E-6B Mercury (usn-e6b) removed from list.js with its PNG, launch and thumb files; anyone who had picked it gets their other picks or the first aircraft.",
  "tests: aircraft counts read from list.js (AIRCRAFT, SPECIAL_N) instead of fixed numbers.",
  "GO / NO-GO (checked against 20 live TAFs: hour states, TEMPO/PROB/BECMG/FM, m/SM and m/s conversions correct): departure before the current hour rolls to tomorrow (was: up to 12 h in the past stayed today → 'outside the TAF validity'); weekday shown for a window or NO-GO time not today; evaluateAgainstMins rounds visibility in the reason to 2 decimals; getCeilingFt / currentMetarCond skip BKN/OVC/VV layers without a height (was NaN, so the ceiling limit was never checked).",
  "releases.js: 5.28.0 sha set to 0efed5e."
 ],
 "stats": null
},
{
 "v": "5.28.0",
 "title": "Compare the Models",
 "date": "2026-12-08",
 "sha": "0efed5e",
 "prev": "ca464bf",
 "summary": "v5.28.0: Compare models in the 24H trend: flight category from Auto, GFS, ECMWF, ICON and JMA hour by hour, an agreement row, the model closest to the METAR over the last hours, and a side-by-side hour detail with the TAF",
 "commits": 1,
 "items": [
  {
   "icon": "🧮",
   "title": "Compare models",
   "desc": "Under the 24H trend, open COMPARE MODELS (or tap Models in the title bar on iPad and desktop) to see the estimated flight category from five weather models side by side: Auto, GFS, ECMWF, ICON and JMA. It loads only when you open it."
  },
  {
   "icon": "🚦",
   "title": "Do the models agree?",
   "desc": "The AGREEMENT row turns green when all models give the same category, amber when they are one category apart, and red when they are two or more apart or the wind differs by 10 kt or more. Where the models disagree, the forecast is less certain."
  },
  {
   "icon": "🎯",
   "title": "Closest to the METAR",
   "desc": "A line shows which model matched the real METARs best over the last hours. Tap any hour to see each model's ceiling, visibility, wind and rain next to the TAF."
  }
 ],
 "notes": [
  "core.js: renderTrendCompare() into #trendCompare / #trendCompare2 (after the trend strips), re-rendered by renderTrendStrips (shared _trendSel hour). Closed by default (efb_trendcmp_open). Auto = meteoDataCache (best_match, no extra request); GFS/ECMWF/ICON/JMA from one Open-Meteo request (models=gfs_seamless,ecmwf_ifs025,icon_seamless,jma_seamless, keys suffixed per model, same past_hours=6 / forecast_hours=24 / timezone=auto), only while open; device cache 30 min in efb_mc_<lat,lon> (one location kept). Models without visibility get a ceiling-only category (striped, marked *). Agreement: category spread 0 / 1 / 2+ or steady/gust spread >= 10 kt. Closest: past hours with an OBS, same category share then mean wind error. Errors show the escaped reason and Retry.",
  "index.html: Models button in both 24H trend headers (hidden below 600 px; the section bar is the control there), #trendCompare containers. Trend guide: one bullet.",
  "tests: smoke test with a mocked multi-model response (no request while closed, one request, rows, agreement colours, closest line, hour detail, device cache, escaped error).",
  "releases.js: 5.27.0 sha set to ca464bf."
 ],
 "stats": null
},
{
 "v": "5.27.0",
 "title": "Raw First on iPad and Desktop",
 "date": "2026-12-08",
 "sha": "ca464bf",
 "prev": "aae2900",
 "summary": "v5.27.0: the phone's raw-first METAR and TAF layout on every screen; iPad landscape and desktop use compact two columns (decoded cards / TAF track record on the right) so the briefing fits on one screen",
 "commits": 1,
 "items": [
  {
   "icon": "📄",
   "title": "Raw first on iPad and desktop",
   "desc": "iPad and desktop now use the same layout as phones: the raw METAR and TAF come first in large type, then the key numbers (wind, visibility, ceiling, temperature, altimeter), then the runway wind. The decoded cards and the forecast chart are one tap away under Decoded view, and the app remembers whether you keep it open."
  },
  {
   "icon": "🖥️",
   "title": "Everything on one screen",
   "desc": "On iPad in landscape and on desktop, the briefing now uses two columns so it fits without scrolling. METAR: the raw report, key numbers and runway wind on the left, the decoded cards always shown on the right. TAF: the raw TAF, GO/NO-GO and the forecast timeline on the left, the TAF track record on the right, with the 24H trend below. iPad in portrait keeps one column with the Decoded view fold."
  },
  {
   "icon": "📊",
   "title": "TAF track record moved up",
   "desc": "The TAF track record now sits right under Decoded view on every screen, above the 24H trend."
  }
 ],
 "notes": [
  "styles.css: the 5.14 raw-first blocks (METAR and TAF) changed from @media (max-width: 819px) to @media all; a new @media (min-width: 820px) block at the end replaces the old 2-column METAR grid (wind-rose column + decoded-card column) with the same flow: children stretched (the old rules set align-self: start), raw METAR 18 px / TAF 16 px, key row 18 px, footer in one row, runway card as a row, decoded metar-grid 4 columns (sky and flight category span 2, temp/dewpoint spans 4). #tafTrack / #tafTrack2 order 8 (after the crosscheck panel, before the 24H trend).",
  "styles.css: ≥1000px compact two columns (grid, explicit rows; the last left row is 1fr so the right column's extra height doesn't open gaps between left rows). METAR: header/raw/key row/footer/runway/ATIS left, metar-grid right (rows 1–6), nearby + source footer full width below; sky + flight category side by side from 1100px. TAF: header/raw/issued/GO-NO-GO/chart head/timeline/crosscheck/MOS left, #tafTrack right (rows 1–8), 24H trend, winds aloft and NOTAM links full width below. Fold buttons hidden at ≥1000px. Overrides the old explicit grid-row of .nearby-container.",
  "core.js: _isWide() (matchMedia 1000px) makes _applyMetarDecoded/_applyTafDecoded add decoded-open on wide screens without changing the saved efb_metar_decoded/efb_taf_decoded choice; re-applied on media change (rotation).",
  "tests: the two raw-first tests now expect the same layout at 1024 px (key row, fold, issued line, order, full width, 4-column decoded grid); TAF test checks the track record sits under the fold and above the 24H trend.",
  "releases.js: 5.26.0 sha set to aae2900."
 ],
 "stats": null
},
{
 "v": "5.26.0",
 "title": "How Good Was the TAF?",
 "date": "2026-12-08",
 "sha": "aae2900",
 "prev": "9e65478",
 "summary": "v5.26.0: TAF track record on the TAF tab: the last 24 hours hour by hour (TAF vs METAR flight category) plus a 7-day summary per day, from aviationweather.gov",
 "commits": 1,
 "items": [
  {
   "icon": "📊",
   "title": "TAF track record",
   "desc": "Under the forecast on the TAF tab, open 📊 TAF track record to see how this airport's TAF did. A strip shows the last 24 hours: what the TAF said, what the METAR reported, and whether it matched. Tap an hour to see both side by side with the METAR text."
  },
  {
   "icon": "📅",
   "title": "7-day summary",
   "desc": "Below the strip, the last 7 days: how often the weather was as forecast or within a TEMPO, how often it was worse or better than forecast, and how often the wind matched (within 30° and 10 kt), with a bar for each day."
  },
  {
   "icon": "ℹ️",
   "title": "Good to know",
   "desc": "It compares each hour's worst METAR with the TAF in force at the time, by flight category. It is a quick guide to how much to trust the forecast here, not official verification. The data comes from the NOAA Aviation Weather Center and uses none of your hourly limit."
  }
 ],
 "notes": [
  "api/weather.js: new type taf_history (4-letter ICAO; no AVWX call, no hourly user limit). AWC has no 'TAFs issued between' query, so the server asks taf?time=issue&date=G (latest TAF issued at or before G) on a 3-hour grid over 7 days + 6 h (59 points) plus 'now', de-duplicates by issue time and slims each TAF to the fields tafStateAt needs. Each grid answer cached per airport (efb:awc:tafh:<ICAO>:<G>) for 9 days (10 min while G is under an hour old or for 'now'); METARs from metar?hours=168 trimmed to [ms, ceiling ft, vis SM, dir, kt, gust, raw], cached 20 min. At most 12 new TAF lookups per request (newest first) through awcBudgetOk; the response says complete / missing / retry and the app asks again. An amendment replaced within 3 h can be missed.",
  "app.js: TAF track record card (#tafTrack, #tafTrack2 under the crosscheck panel). Loads only while open (efb_taftrack_open, per device); each hour's worst METAR vs the TAF in force then (latest issued that covers the time) through tafStateAt: hit, within TEMPO/PROB, worse, better; wind check on the base forecast (30° when both ≥ 6 kt, 10 kt). 24 tappable hour columns, 24 h and 7-day counts, per-day bars. Raw METAR escaped.",
  "core.js: tafTrackStation(icao) after each TAF load (null when the airport has no TAF).",
  "tests: API test (grid cap per request, de-dupe, shared cache, no-TAF airport, validation); browser test (hidden without a TAF, no request while closed, polling until complete, scoring, escaped detail).",
  "releases.js: 5.25.0 sha set to 9e65478."
 ],
 "stats": null
},
{
 "v": "5.25.0",
 "title": "Weather Around You on the Map",
 "date": "2026-12-08",
 "sha": "9e65478",
 "prev": "a30335b",
 "summary": "v5.25.0: dashboard map layers from aviationweather.gov: SIGMET areas worldwide + US G-AIRMETs (follow the forecast slider) and every METAR station in view as a flight-category dot; ◫ Layers in the map toolbar",
 "commits": 1,
 "items": [
  {
   "icon": "⚠️",
   "title": "SIGMET and AIRMET areas on the map",
   "desc": "The dashboard map now shows SIGMET areas worldwide (storms, turbulence, icing, volcanic ash, mountain waves, tropical cyclones) and US G-AIRMETs (IFR, mountains obscured, turbulence, icing, wind shear, strong surface wind). Solid outline = SIGMET, dashed = G-AIRMET. Tap an area for its valid time, levels, movement and the full text. Slide ⏱ Forecast forward and areas that are no longer valid disappear."
  },
  {
   "icon": "📍",
   "title": "Every weather station nearby",
   "desc": "Zoom in and every station that reports a METAR appears as a small dot in its flight-category colour, not just the airports on your dashboard. Tap a dot to read the METAR, open the airport, or add it to your dashboard."
  },
  {
   "icon": "◫",
   "title": "Layers button",
   "desc": "Turn each layer on or off with ◫ Layers in the map toolbar. Your choice is saved. Both layers come from the NOAA Aviation Weather Center, are refreshed every 5 minutes and shared by everyone, so they use none of your hourly limit."
  }
 ],
 "notes": [
  "api/weather.js: new types (no AVWX call, no hourly user limit, checked before trackActivity): hazards = AWC /sigmet + /gairmet (geojson), simplified (coords rounded to 0.01°, expired SIGMETs, non-polygons and freezing-level G-AIRMETs dropped), one shared Redis entry efb:awc:hazards (5 min); metar_area station=LAT_LON,… = 4°×4° tiles (multiples of 4, max 16) from /metar?bbox, newest report per station as [icao, lat, lon, fltCat, obsTime, raw, name], efb:awc:area:<tile> (5 min). Missing tiles are fetched in parallel (sequential took ~0.5 s per tile). Every live AWC call goes through awcBudgetOk (global per-minute budget); tiles over budget come back in pending[] and the client retries in 60 s. Usage counted as calls+awc (live) or calls+cached.",
  "app.js: _mapLayersInit (panes mapHaz z380 and mapStn z450 under the airport pins, canvas renderer with 8 px tap tolerance), _mapLayersUpdate on map open and moveend (400 ms debounce), _mapLayersTime from _applyMapTime. Hazards: _mapHazAt (SIGMET from/to; G-AIRMET within 2 h of its snapshot), _mapRing moves west longitudes east for rings crossing 180°. Stations: from zoom 7, ≤16 tiles, NOW only, dashboard airports skipped; popup with + Dashboard / Open. Prefs efb_map_stations / efb_map_hazards (synced, on by default). #mapLayersBtn in #mapCtlRow, #mapLayersPanel inside #multiMap (a Leaflet control at the bottom left was hidden by the attribution on phones).",
  "Every layer entry point runs through _mapLayersSafe, so an error in the layers can never break the pins, the forecast slider or Route.",
  "core.js: map guide lines for the layers; SYNC_KEYS add efb_map_stations, efb_map_hazards.",
  "tests: API test for both types (filtering, rounding, dedupe, shared cache, tile validation); browser test for the time filter, 180° wrap, escaped popups and the Layers toggle.",
  "releases.js: 5.24.0 sha set to a30335b."
 ],
 "stats": null
},
{
  "v": "5.24.0",
  "title": "Special Aircraft Arrive",
  "date": "2026-12-07",
  "sha": "a30335b",
  "prev": "a6891d0",
  "summary": "v5.24.0: 21 special aircraft (Belugas, Super Guppy, An-124/An-225, Dreamlifter, VC-25B, E-4B, E-3, E-6B, E-767, C-5, B-29 FIFI, L-1011, Ju 52, EVA DA40); group the pickers by manufacturer; new users are offered the Dashboard after setting their default airport",
  "commits": 1,
  "items": [
   {
    "icon": "✨",
    "title": "21 special aircraft",
    "desc": "The Special group now has the Airbus Belugas and BelugaXL, the Super Guppy, the Antonov An-124 and An-225, Boeing's Dreamlifter, the VC-25B, E-4B, E-3 Sentry, E-6B and E-767, the C-5 Galaxy, B-29 FIFI, an L-1011 TriStar, Lufthansa's Ju 52 and EVA Air's DA40 trainer. Pick them for the launch screen or the runway."
   },
   {
    "icon": "🏭",
    "title": "Group aircraft by manufacturer",
    "desc": "In the Startup Aircraft and Runway pickers, Group by now has Maker as well as Airline and Type: Airbus, Boeing, Antonov, Lockheed and more. Searching for a manufacturer works too."
   },
   {
    "icon": "🗂",
    "title": "Tidier aircraft filters",
    "desc": "The airline, type or maker chips no longer run off the right edge. Tap the Airlines / Types / Makers button to open the full list, pick one, and the list closes again; the button shows what you picked."
   },
   {
    "icon": "📊",
    "title": "Dashboard tip for new users",
    "desc": "After you set your default airport for the first time, the app offers to turn on the Dashboard, with your airport as the first card."
   },
   {
    "icon": "📶",
    "title": "Shorter usage chip",
    "desc": "The API usage chip on the Dashboard now reads \"218 / 1000 hr\" (was \"this hr\")."
   }
  ],
  "notes": [
   "aircraft/special: 21 PNGs uploaded on main (73ea551, merged into dev); 7 renamed to lowercase; launch 640×213 and thumb 320×107 WebP made with Pillow (LANCZOS, q82/q80). list.js: entries with special: true, maker, family (VC-25B/E-4B → Boeing 747, E-3/E-6B → Boeing 707, E-767 → Boeing 767).",
   "core.js: AC_GROUPS [airline, type, maker]; _acMaker(a) = a.maker, else Airbus (A3xx) / Boeing (7x7) from the type, else Other (sorted last); search includes the maker. Default shuffle (LAUNCH_DEFAULTS.shuffleAirline) leaves out special aircraft, so the EVA DA40 isn't in the default EVA rotation.",
   "access.js preset whitelist and admin.html: efb_ac_group accepts maker.",
   "app.js suggestDashboard(icao): called by saveDefaultStation only when no default airport was saved before; shown once per device (localStorage efb_dash_tip) and only while the Dashboard is off. acceptDashTip() turns it on and adds the airport if the list is empty. #dashTipModal in index.html.",
   "core.js _acChipsHtml: group chips moved into .la-grp-panel (flex-wrap, hidden until the .la-more button opens it; open state per picker in _acGrpOpen, closed when a group is chosen); the button shows the chosen group and its count, else Airlines / Types / Makers and the number of groups. styles.css: .la-chips wraps instead of scrolling sideways.",
  "releases.js: 5.23.2 sha set to a6891d0."
  ],
  "stats": null
 },
 {
  "v": "5.23.2",
  "title": "A Real Windsock",
  "date": "2026-12-07",
  "sha": "a6891d0",
  "prev": "b7529e9",
  "summary": "v5.23.2: the runway windsock fills band by band like a real one (one band per ~3 kt, straight out at 15 kt); gusts fill it further",
  "commits": 1,
  "items": [
   {
    "icon": "🌬️",
    "title": "A windsock you can read",
    "desc": "The runway windsock now works like a real one: five bands, and each one fills with about 3 knots more wind. 3 kt: the first band stands out; 9 kt: three bands; 15 kt or more: straight out. The rest droop, and in calm air it hangs down. With gusts in the METAR it fills further for a moment every few seconds."
   }
  ],
  "notes": [
   "core.js: _rwSockSvg builds 5 tapering bands, each a <g class=\"s-seg\"> nested in the previous one with its joint as transform-origin; _rwSockAngles(kt) gives each band's droop (n = kt / 3 full bands, the next one part-filled, the rest 28° + 6° per band, limp 82° → 28° from 0 to 3 kt); _rwSockPose sets each band's rotation relative to the previous one. data-bands = full bands. Gusts: when the gust fills more bands, every 6.5 s the gust pose for 1.7 s (data-gusting), not with Reduce Motion; timers cleared on refresh (a refresh mid-gust used to leave it stuck in the gust pose — found by the test) and when the sock is removed.",
   "styles.css: .s-seg transition 1.1 s (0.6 s into a gust); flap ±2.5° (was ±4°); old s-dir / s-gust / rwGust removed.",
   "tests: band count at 0/3/6/9/12/15 kt, droop of the next band, gust fill and sag back."
  ],
  "stats": null
 },
 {
  "v": "5.23.1",
  "title": "Trees Beside the Runway",
  "date": "2026-12-07",
  "sha": "b7529e9",
  "prev": "8bbe04f",
  "summary": "v5.23.1: Christmas trees and snowmen stand on a snow bank beyond the runway; aircraft pass in front of them",
  "commits": 1,
  "items": [
   {
    "icon": "🎄",
    "title": "Trees beside the runway",
    "desc": "In the Christmas theme with the runway scene on, the trees and snowmen now stand on a snow bank on the far side of the runway instead of on the runway itself, and landing and departing aircraft pass in front of them. On phone, iPad and computer."
   }
  ],
  "notes": [
   "styles.css: body.rw-on .xm-floor sits under the runway scene (z 1185 < 1190), bottom 0, ground line --gb = runway height (--rwh: 13 px, 15 px at ≥ 820 px, plus the home bar) + 5 px; the 9 px snow drift is shown again with its bottom on the runway's far edge (fill hidden); the runway scene's fade background is off in Christmas so it doesn't cover the trees. Runway off: unchanged.",
   "tests: runway test checks the snow bank sits on the runway edge, the tree stands on the snow and the ground is behind the aircraft."
  ],
  "stats": null
 },
 {
  "v": "5.23.0",
  "title": "Special Aircraft & Admin Setup",
  "date": "2026-12-07",
  "sha": "8bbe04f",
  "prev": "1b22132",
  "summary": "v5.23.0: Special aircraft group (any airline, carrier or air force), admin can set a user's app settings (applied once on next launch)",
  "commits": 1,
  "items": [
   {
    "icon": "✨",
    "title": "Special aircraft",
    "desc": "Special liveries and one-off aircraft from any airline, carrier or air force now have their own Special group in Startup Aircraft and the Runway scene (marked ✨). Grouped by type, they sit with their type. Search \"special\" to find them all."
   },
   {
    "icon": "🎛",
    "title": "Help from your admin",
    "desc": "If you'd like a hand with settings, your admin can now set up your theme, startup aircraft, favorites, runway scene, live weather and dashboard grouping for you. They're applied the next time you open the app, and you can still change anything afterwards."
   },
   {
    "icon": "🌬️",
    "title": "Windsock gusts",
    "desc": "The runway windsock already shows the loaded airport's METAR wind. Now, when the METAR reports gusts, it also lifts up every few seconds to the gust strength and sags back."
   }
  ],
  "notes": [
   "aircraft/list.js: optional special: true → key 'Special' (after the airlines) when grouping by airline, ✨ on the card, 'special' in the search text; by type they use their family (new: military-style types F-16V → F-16, C-130H → C-130). Not in the default EVA Air shuffle.",
   "api/access.js: admin actions preset_get / preset_set / preset_clear (admin password, user must exist). Stored in its own key efb:users:<C>:preset = {v, at, settings}; the user record is not touched. Whitelist with value checks (theme, launch mode/aircraft/picks, favorites, picker grouping, runway activity/ops/mode/picks/tower, live weather, dashboard grouping/card style); ids /^[a-z0-9][a-z0-9-]{0,47}$/, lists ≤ 300. get_config returns that user's preset ({v, settings}, re-checked) when the code is active. delete also removes the preset.",
   "core.js: applyAdminPreset() from get_config: once per version per device (efb_preset_applied, device-local), through setTheme / setDashGroupMode / setDashCardStyle / syncPref so the values sync like the user's own; re-renders runway, weather, pickers, next launch aircraft and the dashboard; toast. admin.html: 🎛 Settings per user (modal with the same options; 'don't change' fields are not sent).",
   "core.js/styles.css: windsock gust lift — new .s-gust group; when METAR gust > wind and the gust angle is > 2° higher, data-gust=1 and --sock-gust = gust angle − wind angle; rwGust 6.5 s cycle (off with Reduce Motion).",
   "public/aircraft: images moved into one folder per operator (eva-air/, china-airlines/, starlux/) plus special/ (README there), each with the original PNGs and launch/ + thumb/ WebP; list.js, sw.js precache, the launch-screen fallback image in index.html and tests updated. Ids unchanged, so users' choices are kept.",
   "tests: preset API test (whitelist, 404, 401, get_config per user, clear); preset smoke test (applied once, user change kept, new version re-applies); picker test covers Special."
  ],
  "stats": null
 },
 {
  "v": "5.22.0",
  "title": "Arrange the Dashboard",
  "date": "2026-12-07",
  "sha": "1b22132",
  "prev": "a7cf20d",
  "summary": "v5.22.0: arrange the dashboard in any grouping (move airports inside their group, move groups), drag or arrows",
  "commits": 1,
  "items": [
   {
    "icon": "⇅",
    "title": "Arrange your dashboard",
    "desc": "Tap ⇅ Arrange on the Dashboard to put airports in the order you want, now also when they're grouped by country, continent or your own groups. Drag an airport by its ⠿ handle or tap ◀ ▶; airports move inside their group. ▲ ▼ on a group header moves the whole group. Favourites stay on top. Tap Done and the order is saved and synced."
   }
  ],
  "notes": [
   "app.js: Arrange mode replaces the old flat-only Reorder (initSortable stays for the world clock). Cards move inside their section: Custom groups permute the group's own icaos; every other section permutes efb_multi_airports in place (_dashPermute keeps other groups' slots). Groups: Custom reorders efb_dash_custom_groups; Country/Continent keep efb_dash_group_order {country:[…], continent:[…]} (json, synced; groups not in the list follow alphabetically). Favourites and the 'All airports' section stay fixed.",
   "app.js: drag by the ⠿ handle with Pointer Events (mouse, pen, touch; listeners on window, touch-action none, edge auto-scroll of the real scroll container) plus ◀ ▶ / ▲ ▼ buttons (disabled at the ends, focus follows the moved item). While arranging, a capture-phase click handler stops card taps (open airport) and header taps (collapse); tab swipes are off; switching to Map ends arranging.",
   "tests: dashboard Arrange smoke test (flat, country, custom; drag; favourites pinned; reload keeps the order; taps open airports after Done)."
  ],
  "stats": null
 },
 {
  "v": "5.21.0",
  "title": "Aircraft Search & Snowmen",
  "date": "2026-12-07",
  "sha": "a7cf20d",
  "prev": "7d6929d",
  "summary": "v5.21.0: search aircraft by name in both pickers, two different snowmen with a smoother fight and fall, fewer server calls per weather request",
  "commits": 1,
  "items": [
   {
    "icon": "🔍",
    "title": "Search aircraft",
    "desc": "Startup Aircraft and the Runway scene picker now have a search box. Type an airline, type or livery, like \"pikachu\", \"a350 1000\" or \"eva lolly\", and only the matching aircraft show."
   },
   {
    "icon": "⛄",
    "title": "Two different snowmen",
    "desc": "In the Christmas theme the snowmen are now two different characters: a tall one with a top hat and red scarf, and a short round one with a knitted beanie and mittens. Throws wind up and follow through, hits make them wobble, and in the finale they tip over smoothly, bounce, lose their heads and hats, then melt. The rebuild stacks them back up ball by ball."
   },
   {
    "icon": "⚡",
    "title": "Lighter on the server",
    "desc": "Each weather request now uses about a third fewer database operations, and the usage chip on the dashboard refreshes every 5 minutes instead of every minute. Nothing changes on screen; it lets more people use the app on the same plan."
   }
  ],
  "notes": [
   "api/weather.js: countUsage, trackActivity, the live-hour hash and AVWX key usage use pipelined INCR/HINCRBY and set EXPIRE only when a counter is new (value 1) or every 100th count (repairs a lost TTL) — steady cache hit 7 Redis commands (was 11); selectBestKey reads all key usages + the round-robin pointer with one MGET (was N+1 GETs); fetchWithRotation takes the usage from the INCR result. Access validation unchanged.",
   "api/my-usage.js: one MGET (was 7 GETs). core.js: usage chip polls every 5 min (was 60 s).",
   "core.js/styles.css: aircraft search (.la-search) in both pickers; every word must match airline/type/name/livery/id/family (spaces and dashes ignored); filters the rendered cells in place (focus kept), re-applied after each render, combines with the chip filter.",
   "index.html/styles.css: two snowman SVGs (tall 3-ball top hat + red scarf; short 2-ball beanie + mittens), right one half a cycle behind; windmill throws, recoil, parabolic balls by transform; finale roll about the base with ease-in, bounce, head and hat come off, melt to puddle; ball-by-ball rebuild. transform/opacity only, fresh nodes per stage (unchanged).",
   "tests: Redis budget API test (≤ 7 commands per steady hit, TTLs kept, my-usage = 1 command); picker search; snowmen differ."
  ],
  "stats": null
 },
 {
  "v": "5.20.0",
  "title": "Aircraft Types & Favorites",
  "date": "2026-12-07",
  "sha": "7d6929d",
  "prev": "be79c78",
  "summary": "v5.20.0: group aircraft by airline or type, ★ favorite aircraft (Favorites launch mode, Favorites on the runway), rain only (straight, no wind streaks), live weather off by default",
  "commits": 1,
  "items": [
   {
    "icon": "🗂️",
    "title": "Group by aircraft type",
    "desc": "The Startup Aircraft and Runway scene pickers can now be grouped by airline or by aircraft type (Airbus A350, Boeing 777 …). Tap Group by → Type. New aircraft land in the right group automatically."
   },
   {
    "icon": "⭐",
    "title": "Favorite aircraft",
    "desc": "Tap the ☆ on any aircraft to make it a favorite. Choose Favorites in Startup Aircraft to shuffle only those on the launch screen, or Favorites in the Runway scene to fly only those. One list, shared by both, and synced like your other settings."
   },
   {
    "icon": "🌧️",
    "title": "Live weather is opt-in",
    "desc": "Live weather now starts off. Turn it on in Settings → Visuals → Live weather. Rain falls straight down, and only rain shows: wind streaks appear only when it's windy and dry (the windsock still shows the wind)."
   }
  ],
  "notes": [
   "core.js: shared picker helpers _acGroupBy (efb_ac_group airline|type, synced), _acFamily (optional a.family in aircraft/list.js, else 'Airbus A###' / 'Boeing 7x7' from the type name, else its first word), _acChipsHtml/_acFilterList/_acGridHtml/_acCell. ★ favorites in efb_ac_favs (json, synced) via toggleAcFav(); the star never changes Picked. Startup Aircraft modes one | rotate | favs | all (index.html launch script reads efb_ac_favs for favs); runway modes all | picks | favs.",
   "core.js: efb_wx_fx now defaults to off (only 'on' turns it on); rain particles have vx 0 (no lean with wind); wind streaks only when there is no rain/snow/storm, and the Rain preview is rain only (was rain + 14 kt wind).",
   "tests: new picker test (type grouping incl. unknown types and family override, stars, Favorites mode in both pickers, launch screen from favorites); live weather test checks off by default and straight rain."
  ],
  "stats": null
 },
 {
  "v": "5.19.0",
  "title": "Live Weather & Tower",
  "date": "2026-12-07",
  "sha": "be79c78",
  "prev": "7c84cd7",
  "summary": "v5.19.0: live weather effects from the METAR, runway tower + windsock, gusty approaches, snowball fight finale (one round, then melt)",
  "commits": 1,
  "items": [
   {
    "icon": "🌦️",
    "title": "Live weather",
    "desc": "Rain, snow, thunderstorms, fog and strong wind now show over the app, taken from the METAR of the airport you've loaded. Settings → Visuals → Live weather lets you turn it on or try each one for 8 seconds. Paused in the Christmas theme, which has its own snow."
   },
   {
    "icon": "🗼",
    "title": "Tower and windsock",
    "desc": "Turn on a control tower with a blinking beacon and a windsock beside the runway (Settings → Visuals → Runway scene). The sock hangs limp in calm air, stands straight out at 15 kt or more and flaps in gusts, just like the real one. In gusty wind, landing aircraft bob a little on the approach."
   },
   {
    "icon": "⛄",
    "title": "Snowball fight finale",
    "desc": "The snowmen at the bottom now fight one round, then both throw at once, both get hit, topple over and melt. They're rebuilt three minutes later. Prefer the endless fight? Christmas options → Snowball fight → Keep going."
   }
  ],
  "notes": [
   "core.js: wxParseMetar(raw, wind) reads only the observation's weather groups (stops at RMK/TEMPO/BECMG/NOSIG and colour states, starts after the DDHHMMZ group): rain/drizzle/ice pellets/hail → rain 1–3, SN/SG → snow 1–3, TS → storm (VC = distant flashes only), FG → fog 2 (MI/BC/PR FG = 1), BR/HZ/FU/DU/SA → fog 1; wind from the decoded wind: windy 2 at ≥20 kt or gusts ≥25, 1 at ≥12 or ≥18. Hooked at the top of renderMetar. One canvas (.wx-fx, z 1185, DPR ≤ 2, particle counts scale with screen area, paused while hidden) + a CSS fog layer; lightning is a soft brightening (max 0.13, every 7–18 s). efb_wx_fx on|off (default on, synced). Blocked in Cockpit Night and Reduce Motion (previews too) and paused in Christmas (previews allowed).",
   "core.js/styles.css: efb_runway_tower on|off (default off, synced): inline-SVG tower (blinking beacon) and windsock on the far edge of the runway; sock angle −72° → 0° from 0 → 15 kt, flaps slow/fast by gusts; _rwPath(…, windy) adds a small bob/pitch wobble to approaches that fades out before the flare. _wx* state and tower drawings are var/function so the runway code can use them while core.js loads.",
   "index.html/styles.css: Christmas option fight: 'finale' (default) | 'endless'. fightCycle(): one 6.4 s round → finale (7.2 s: simultaneous throws, both hit, topple, melt into puddles) → removed → rebuilt after 3 min → fight again. stageFight() inserts fresh nodes for each stage (.xm-fin / .xm-reb) instead of swapping running animations (first version did that and WebKit pages stopped responding in CI); no blur filter. Launch screen unchanged.",
   "README.md rewritten for 5.x (features, how it works, endpoints, environment variable names, development, layout)"
  ],
  "stats": null
 },
 {
  "v": "5.18.0",
  "title": "China Airlines & STARLUX",
  "date": "2026-12-07",
  "sha": "7c84cd7",
  "prev": "47bb89a",
  "summary": "v5.18.0: China Airlines and STARLUX fleets added; runway scene wheels on the runway on iPad; METAR GO name top-left on iPad and desktop (tap = back to the dashboard)",
  "commits": 1,
  "items": [
   {
    "icon": "✈️",
    "title": "China Airlines and STARLUX",
    "desc": "16 more aircraft: 10 from China Airlines (including the Pikachu Jet, SkyTeam and Carbon Fiber liveries) and 6 from STARLUX (including both AirSorayama A350-1000s). Pick them for the launch screen in Settings → Visuals → Startup Aircraft; they also fly in the runway scene."
   },
   {
    "icon": "🛬",
    "title": "On the runway on iPad",
    "desc": "On iPads with a home bar, runway scene aircraft floated above the runway. They now land and roll on it."
   },
   {
    "icon": "🏠",
    "title": "METAR GO at the top",
    "desc": "On iPad and computers, the METAR GO logo and name now sit at the top left. Tap it to go back to the dashboard."
   }
  ],
  "notes": [
   "list.js: 10 cal-* (airline 'China Airlines') + 6 jxa-* (airline 'STARLUX') entries; launch WebP 16–23 KB, thumbs 6–8 KB, made from the uploaded PNGs",
   "styles.css: runway sizes from --rw-sb (env safe-area bottom) + --rw-base (13 px, 15 px at ≥820); plane/puff bottom = sb + base − 7. 5.17.0/5.17.1 set the ≥820 strip to a fixed 15 px without the safe area while the plane kept it, so iPads with a home bar (~20 px) showed the plane ~11 px above the runway; ≥820 page padding now adds the safe area",
   "index.html/styles.css/core.js: #appBrand button (icon-192 + METAR GO) in a new 'brand' grid area left of the top bar at ≥820 (smaller at 820–1099 for the 138 px column), hidden on phones; goHome() opens Dashboard when Dashboard mode is on, else METAR, and scrolls to the top; joins the app-reveal and map-fullscreen rules"
  ],
  "stats": null
 },
 {
  "v": "5.17.1",
  "title": "Smoother Landings",
  "date": "2026-12-07",
  "sha": "47bb89a",
  "prev": "d572947",
  "summary": "v5.17.1: runway scene aircraft sit on the runway (iPad and wider screens) and land with a smooth glide, flare and rollout",
  "commits": 1,
  "items": [
   {
    "icon": "🛬",
    "title": "Wheels on the runway",
    "desc": "Aircraft in the runway scene now roll along the runway itself instead of floating just above it, most noticeably on iPad."
   },
   {
    "icon": "🪶",
    "title": "Smoother touchdowns",
    "desc": "Landings follow one smooth path: a steady approach, a gentle flare, a soft touchdown, then a smooth slow-down as the aircraft rolls off the right side of the screen. Takeoffs speed up and climb away past the right edge. No more fading out mid-screen."
   }
  ],
  "notes": [
   "core.js: _rwWheelGap(img) reads the lowest solid row of each aircraft image once via canvas (12–23% of the image height was empty under the gear) and moves the plane down by it; transform-origin at the main gear; _rwPath(kind, W, w, gap) builds 91 keyframes from smooth curves (integrated speed profile, straight glide + Hermite flare to near-zero sink, smoothstep pitch) instead of 7 joined segments; no fade: both paths end as the tail clears the right edge (x key at t=1 = W + 2), touchdown at 34% of the time (~30–40% of the width), liftoff ~45–52% of the width; plane parked at translateX(-200px) until its animation starts; duration 8–18 s"
  ],
  "stats": null
 },
 {
  "v": "5.17.0",
  "title": "Runway Scene",
  "date": "2026-12-06",
  "sha": "d572947",
  "prev": "b8f1438",
  "summary": "v5.17.0: a runway along the bottom of the screen in every theme; now and then an aircraft from the fleet lands or takes off",
  "commits": 1,
  "items": [
   {
    "icon": "🛬",
    "title": "Runway scene",
    "desc": "A runway now runs along the bottom of the screen in every theme. Every minute or two, one of the aircraft from the startup fleet lands or takes off. In the Christmas theme the runway takes the place of the snow."
   },
   {
    "icon": "⚙️",
    "title": "Your choice of traffic",
    "desc": "Settings → Visuals → Runway scene: how often (Off, Calm, Busy or only when you refresh), landings, takeoffs or both, and all aircraft or only the ones you tick. Tap “Watch one now” to see one straight away."
   },
   {
    "icon": "🌙",
    "title": "Quiet at night",
    "desc": "The runway is off in Cockpit Night to protect night vision, and when your device has Reduce Motion turned on."
   }
  ],
  "notes": [
   "core.js: runway block after the startup-aircraft picker; prefs efb_runway (off|calm|busy|refresh, default calm), efb_runway_ops (both|land|takeoff), efb_runway_mode (all|picks), efb_runway_picks (absent = all), all in SYNC_KEYS; body > .rw-scene + body.rw-on; one movement at a time via Web Animations (translate/rotate keyframes), image decoded first (6 s timeout, else skipped), no repeat of the last aircraft; calm 70–130 s, busy 35–55 s, refresh = after loadData succeeds (20 s minimum gap); paused while hidden or while the launch screen shows; MutationObserver on body class for cockpit-dark; prefers-reduced-motion listener",
   "styles.css: .rw-scene fixed bottom strip (z 1190, under the Christmas trees, pointer-events none), per-theme colours, phosphor green filter on the plane, Christmas snow banks and .xm-drift hidden while rw-on; page padding for the strip when the Christmas ground isn't already making room",
   "index.html: Settings → Visuals → Runway scene fold (#runwayFold), rendered only when opened"
  ],
  "stats": null
 },
 {
  "v": "5.16.1",
  "title": "Star Alliance 787",
  "date": "2026-12-06",
  "sha": "b8f1438",
  "prev": "a25bdeb",
  "summary": "v5.16.1: launch screen shuffles the whole EVA Air fleet by default; EVA 787-9 Star Alliance livery added",
  "commits": 1,
  "items": [
   {
    "icon": "🔀",
    "title": "EVA Air shuffle by default",
    "desc": "Unless you have chosen otherwise, the launch screen now shuffles the whole EVA Air fleet. Change it any time in Settings → Visuals → Startup Aircraft."
   },
   {
    "icon": "⭐",
    "title": "Star Alliance 787-9",
    "desc": "EVA Air's 787-9 in Star Alliance livery joins the startup aircraft."
   }
  ],
  "notes": [
   "list.js: window.LAUNCH_DEFAULTS { mode: 'rotate', shuffleAirline: 'EVA Air' } used while no choice is saved; efb_launch_picks absent = default set (not written until changed); a pre-5.16.1 single pick without a saved mode stays as One; eva-787-star added (launch 15 KB, thumb 6 KB)"
  ],
  "stats": null
 },
 {
  "v": "5.16.0",
  "title": "EVA Air Fleet & Shuffle",
  "date": "2026-12-06",
  "sha": "a25bdeb",
  "prev": "e2623e1",
  "summary": "v5.16.0: 11 EVA Air aircraft and liveries for the launch screen; One / Shuffle picks / Surprise me; picker grouped by airline",
  "commits": 1,
  "items": [
   {
    "icon": "✈️",
    "title": "11 EVA Air aircraft",
    "desc": "Pick from the EVA Air fleet for the launch screen, including the Sanrio special liveries (Pinky, Besties, Lolly, Celebration and Joyful Dream jets) and the 777F freighter."
   },
   {
    "icon": "🔀",
    "title": "Shuffle your favourites",
    "desc": "Settings → Visuals → Startup Aircraft: keep One aircraft, Shuffle the ones you tick, or let Surprise me pick any. Aircraft are grouped by airline, with airline filters."
   },
   {
    "icon": "⚡",
    "title": "No waiting for pictures",
    "desc": "The next launch's aircraft downloads quietly in the background, so the takeoff never waits. Pictures are small (about 15–20 KB each) and the picker only loads them when you open it."
   }
  ],
  "notes": [
   "public/aircraft/list.js: airline / type / livery per entry; launch/*.webp 640×213 (13–21 KB) and thumb/*.webp 320×107 (4–6 KB) made from the uploaded PNGs (trimmed, centred); default launch image is aircraft/launch/eva-b787-9.webp (precached)",
   "Modes in efb_launch_mode (one | rotate | all, synced) + efb_launch_picks (synced); 5.15 'random' maps to Surprise me; launch inline script prefers efb_launch_next (device-local) when allowed; prepareNextLaunchAircraft() 3 s after load and after every Settings change picks the next one (never the one just shown when there is a choice) and pre-loads it into the service-worker cache",
   "Picker renders only while the fold is open (thumbnails load on open); airline chips (+ ★ Selected in Shuffle) and airline headings; radio cards in One, checkboxes in Shuffle, dimmed in Surprise me"
  ],
  "stats": null
 },
 {
  "v": "5.15.3",
  "title": "MOS Backup Source",
  "date": "2026-12-06",
  "sha": "e2623e1",
  "prev": "622c743",
  "summary": "v5.15.3: when the usual MOS source (IEM) is down, LAMP comes straight from NOAA's bulletin (next 25 h)",
  "commits": 1,
  "items": [
   {
    "icon": "🛰",
    "title": "MOS backup source",
    "desc": "If the usual MOS source is down, the hourly LAMP guidance now comes straight from NOAA (next 25 hours), marked as a backup. The longer NBM outlook returns when the usual source is back."
   }
  ],
  "notes": [
   "api/mos: order IEM → NOAA LAMP bulletin (tgftp FOUS11 KWNO, all stations, ~0.5 MB gzipped) → last saved run (stale); parseLampBulletin slices fixed 3-char columns (NG gust, 99/999 missing, WDR ×10, day rollover); IEM skipped for 5 min after a failure (efb:mos2:iemdown); backup cached 5 min, marked backup: true, not saved as the last IEM copy; warm instances reuse the bulletin 5 min",
   "MOS card: .mos-backup note when d.backup"
  ],
  "stats": null
 },
 {
  "v": "5.15.2",
  "title": "MOS During Outages",
  "date": "2026-12-06",
  "sha": "622c743",
  "prev": "5ab0633",
  "summary": "v5.15.2: when the MOS source is down, show the last saved run (up to 12 h old) with a clear warning instead of nothing",
  "commits": 1,
  "items": [
   {
    "icon": "⚠️",
    "title": "MOS during outages",
    "desc": "If the MOS data source is down, the MOS card shows the last run the app saved (up to 12 hours old) with a warning and its age, instead of going blank. Hours already past are hidden."
   }
  ],
  "notes": [
   "api/mos: every good result also saved as efb:mos2:last:{ICAO} (12 h); when IEM fails and that exists, 200 with stale: true and Cache-Control no-store (not written to the 10-min cache); otherwise 502 as before",
   "MOS card: .mos-stale warning under the run-age line when d.stale (age line already turns amber after 3 h, red after 6 h)"
  ],
  "stats": null
 },
 {
  "v": "5.15.1",
  "title": "Tidier Settings",
  "date": "2026-12-06",
  "sha": "5ab0633",
  "prev": "faf8be2",
  "summary": "v5.15.1: Christmas options and Startup Aircraft fold into one line in Settings; tap to open",
  "commits": 1,
  "items": [
   {
    "icon": "🗂",
    "title": "Tidier Settings",
    "desc": "Christmas options and Startup Aircraft now fold into one line that shows your current choice. Tap the line to change it."
   }
  ],
  "notes": [
   "Settings → Visuals: #xmasOptions and #launchAircraftRow use <details class=set-fold> (summary = title · current choice · ▾); collapsed by default; Christmas fold state kept across re-renders (XMAS._fold) and opened by the season note's Open Christmas options button"
  ],
  "stats": null
 },
 {
  "v": "5.15.0",
  "title": "Choose Your Aircraft",
  "date": "2026-12-06",
  "sha": "faf8be2",
  "prev": "a06fe39",
  "summary": "v5.15.0: pick the aircraft on the launch screen (Settings → Visuals → Startup Aircraft), or random each launch",
  "commits": 1,
  "items": [
   {
    "icon": "✈️",
    "title": "Choose your startup aircraft",
    "desc": "Pick which aircraft takes off on the launch screen in Settings → Visuals → Startup Aircraft, or let the app pick one at random each time it opens."
   }
  ],
  "notes": [
   "public/aircraft/: list.js (window.LAUNCH_AIRCRAFT: id, name, src), the aircraft PNGs and README.md (image specs + how to add); list.js loads right after the launch image; inline script swaps the image before the splash shows; unknown id → default; image load error → /plane.png",
   "Settings → Visuals: #launchAircraftRow picker with thumbnails (Random each launch once there are 2+ aircraft); efb_launch_aircraft synced with cloud settings ('str')"
  ],
  "stats": null
 },
 {
  "v": "5.14.1",
  "title": "Raw TAF First",
  "date": "2026-12-06",
  "sha": "a06fe39",
  "prev": "0bd434f",
  "summary": "v5.14.1: phone TAF view starts with the raw TAF, issued time and GO/NO-GO; forecast chart under Decoded view",
  "commits": 1,
  "items": [
   {
    "icon": "📄",
    "title": "Raw TAF first",
    "desc": "On phones the TAF view now starts with the raw TAF, when it was issued and how long it has left, then GO/NO-GO. The forecast timeline and details are under Decoded view — tap to open; the app remembers your choice."
   }
  ],
  "notes": [
   "Phones only (max-width 819px): TAF views (#tab-taf, #weather-taf-pane) reordered with CSS order; .taf-head, .taf-viz-container and the crosscheck panel folded behind .taf-decode-toggle (efb_taf_decoded); new .taf-issued-line mirrors #tafIssued; iPad/desktop unchanged",
   "TAF timeline: the active period's NOW label now stacks under the period type (was run together as FROMNOW)"
  ],
  "stats": null
 },
 {
  "v": "5.14.0",
  "title": "Compact Phone View",
  "date": "2026-12-06",
  "sha": "0bd434f",
  "prev": "9ab5057",
  "summary": "v5.14.0: compact phone view — raw METAR and key numbers first; cleaner dashboard with Report in the toolbar",
  "commits": 1,
  "items": [
   {
    "icon": "📄",
    "title": "Raw METAR first",
    "desc": "On phones the METAR view now starts with the raw METAR and one row of key numbers (wind, visibility, ceiling, temperature/dew point, altimeter), then runway crosswind. The decoded cards are under Decoded view — tap to open; the app remembers your choice."
   },
   {
    "icon": "🗂",
    "title": "Cleaner dashboard",
    "desc": "More airports fit on screen: the report age sits next to the flight category, and ⚑ Report moved next to Refresh — pick the airport in the report."
   }
  ],
  "notes": [
   "Phones only (max-width 819px): METAR views (#tab-metar, #weather-metar-pane) reordered with CSS order; .metar-grid folded behind .metar-decode-toggle (efb_metar_decoded); iPad/desktop unchanged",
   "renderMetarKeyRow: wind / vis / ceiling / T-Td / altimeter written as the METAR gives them (VRB, Calm, M for minus, A or Q); flight category badge next to RAW METAR",
   "Dashboard: raw card age moved into the header next to the category badge (all sizes); per-card Report removed; #dashReportBtn in the toolbar opens Report with an airport picker (loaded + dashboard airports + None); phones hide the intro sentence and tighten card spacing; Grid/Map + AWC GFA + Webcams fit one row on phones (labels GFA, Cams)"
  ],
  "stats": null
 },
 {
  "v": "5.13.0",
  "title": "Report a Problem",
  "date": "2026-12-06",
  "sha": "9ab5057",
  "prev": "c17f279",
  "summary": "v5.13.0: report a problem from Settings or an airport card; replies from the admin under My reports",
  "commits": 1,
  "items": [
   {
    "icon": "⚑",
    "title": "Report a problem",
    "desc": "Something looks wrong? Tap ⚑ Report on an airport card, or Settings → Report a problem. The airport and the weather text you saw are attached, so the admin can check exactly what you saw."
   },
   {
    "icon": "💬",
    "title": "Replies",
    "desc": "See the status of your reports and replies from the admin under Settings → My reports."
   }
  ],
  "notes": [
   "api/access: report_submit / report_mine / report_read (active access code), report_list / report_update (admin); stored 180 days, 10 reports per code per day, plain text only",
   "Attached (shown to the user before sending): airport, METAR/TAF text on screen, app version, device, installed app or browser, screen, last 5 JavaScript errors",
   "get_config returns report_replies (unread replies) for the Settings badge; admin console Reports tab with status, reply and a count of new reports"
  ],
  "stats": null
 },
 {
  "v": "5.12.1",
  "title": "Admin Fix",
  "date": "2026-12-06",
  "sha": "c17f279",
  "prev": "92ead17",
  "summary": "v5.12.1: admin console user page is easier to leave on a phone",
  "commits": 1,
  "items": [],
  "notes": [
   "Admin console user page: sticky top bar with Done and previous/next user buttons (follows the list's current filter and sort), swipe down on the top bar to close, Escape closes",
   "Admin console: the name box no longer grabs focus on touch screens (stopped the keyboard covering the page); background no longer scrolls behind the user page"
  ],
  "stats": null
 },
 {
  "v": "5.12.0",
  "title": "Announcements",
  "date": "2026-12-05",
  "sha": "92ead17",
  "prev": "7edd509",
  "summary": "v5.12.0: announcements from the admin; maintenance notes; admin console usage history and controls",
  "commits": 1,
  "items": [
   {
    "icon": "📣",
    "title": "Announcements",
    "desc": "News about the app (a new feature, planned maintenance) now appears at the bottom of the screen. Tap ✕ to hide it; it won't come back on this phone."
   },
   {
    "icon": "🛠",
    "title": "Maintenance notes",
    "desc": "When the app is down for maintenance, the maintenance page can now say when it will be back."
   }
  ],
  "notes": [
   "Announcement banner from get_config (id, text, level), dismissed per id (efb_announce_dismissed), text only (no HTML)",
   "Maintenance: MAINTENANCE_MODE env or the admin console switch; /api/status returns the admin's note, shown on the maintenance page",
   "Admin console: per-user usage history (90 days) and charts, limit suggestions, last seen and app version, per-user tool visibility, announcement and maintenance controls",
   "Usage counters kept 91 days (were 48 h); activity written in one Redis pipeline per request"
  ],
  "stats": null
 },
 {
  "v": "5.11.1",
  "title": "Forgotten Codes",
  "date": "2026-12-05",
  "sha": "7edd509",
  "prev": "1463d2d",
  "summary": "v5.11.1: restore your backup on a new phone with just your access code; access code kept safe if iOS clears app data",
  "commits": 1,
  "items": [
   {
    "icon": "🔄",
    "title": "Forgot your Backup Code?",
    "desc": "Your Cloud Backup is now linked to your access code. On a new phone or after reinstalling, enter your access code and tap Restore Your Backup: no Backup Code needed. The restore screen also has a Forgot your Backup Code? button. The link is made whenever the app is opened with Cloud Backup on, so you don't need to do anything."
   },
   {
    "icon": "🔑",
    "title": "Access code kept safe",
    "desc": "The app keeps a second copy of your access code, like it already does for the Backup Code, so it isn't lost if iOS clears the app's data. Forgot your access code? Ask the admin to resend it."
   }
  ],
  "notes": [
   "api/settings: efb:backuplink:<CODE> = {pin} (1-year rolling TTL), written on every save sent with a valid active x-access-code and by POST {pin, link:true} (needs a PIN with data); GET ?linked=1 + x-access-code returns {found, pin}; 403 without a valid active code; existing backups and user records are never changed",
   "Client: sync POSTs send x-access-code; linkBackupToAccessCode once a day on start and after a restore; storage setup shows Restore Your Backup when a link is found; Forgot your Backup Code? on the restore screen",
   "Access code mirrored to IndexedDB (_efb_access_code) on entry and on each successful validate, recovered when localStorage is empty, removed when revoked; keep-alive rewrites it; Factory Reset still clears it",
   "Access gate: 'Forgot your code? Ask the admin to resend it.'"
  ],
  "stats": null
 },
 {
  "v": "5.11.0",
  "title": "Compare Sources",
  "date": "2026-12-05",
  "sha": "1463d2d",
  "prev": "555a85e",
  "summary": "v5.11.0: tap the flight-category badge to compare METAR, TAF, MOS and the model for the next 12 hours",
  "commits": 1,
  "items": [
   {
    "icon": "⚖️",
    "title": "Compare sources",
    "desc": "Tap the VFR/IFR badge at the top to see the observed METAR, the TAF, MOS and the model side by side for now and the next 12 hours, in that order of priority. Hours where they disagree have a yellow edge, a source that forecasts worse than the one above it gets a yellow ring, and tapping an hour shows wind, visibility and ceiling from each. TEMPO groups are shown too. The colour legend is at the bottom of the sheet. For planning, alongside an official briefing."
   }
  ],
  "notes": [
   "openCompare() on #headerCat (was toggleLegend); re-uses #guideModal with .cmp-open (92vh); legend opens directly when no METAR/TAF is loaded",
   "Per hour (now + 12 h): METAR (now only, lastMetarObj/currentWind), TAF via tafStateAt (now also returns wind; TEMPO/PROB as temp), MOS LAMP within 30 min else NBM within 90 min, model via meteoIndexAt within 45 min + modelFlightCategory/modelCeilingFt",
   "Disagree = more than one category among available sources; worse ring = a lower-priority source with a worse category than the highest-priority one; bottom line per source = worst category and when it starts (TAF adds a worse TEMPO/PROB)",
   "Model or MOS still downloading: the sheet re-renders every second for up to 15 s"
  ],
  "stats": null
 },
 {
  "v": "5.10.5",
  "title": "MOS Fixes",
  "date": "2026-12-05",
  "sha": "555a85e",
  "prev": "f34549a",
  "summary": "v5.10.5: MOS NOW line; no more 99 kt for hours with no wind forecast; 'on and off' when bad weather comes back; new runs sooner; snow no longer pauses for power saving",
  "commits": 1,
  "items": [
   {
    "icon": "📈",
    "title": "MOS fixes",
    "desc": "Hours with no LAMP wind forecast showed a wind of 99 kt; they now show a dash (no value). When bad weather comes and goes, the summary says \"on and off until …\" instead of ending at the first break, and says when it gets bad again. MOS also picks up each new hourly run sooner."
   },
   {
    "icon": "⏱️",
    "title": "MOS shows now",
    "desc": "A white NOW line on the MOS strip marks the current time, so you can see at a glance how far ahead each block is. It moves along every minute."
   },
   {
    "icon": "❄️",
    "title": "Snow keeps falling",
    "desc": "Snow no longer pauses for Low Power Mode: it uses little power. Prefer less? Settings → Theme → Snow lasts."
   }
  ],
  "notes": [
   "api/mos: wind speed and gust 99+ = missing (IEM LAMP rows with WDR 990, WSP 99, GST 999, seen at KMHR 07–11Z); Redis TTL 30 → 10 min, HTTP cache 10 → 5 min, so the shown run trails IEM by ~15 min at most",
   "MOS summary: 'until' = first better hour after the LAST worst hour; ', on and off until HHZ' when the worst category comes and goes; worst-now case adds ', IFR again from …' when it returns",
   "MOS: NOW line on the LAMP strip at ((now − first hour) / 1 h + ½) / blocks, label kept inside the strip at the edges, repainted every minute and on return to the app",
   "Snow: power-saving pause from 5.10.4 removed (frame-rate sampling, battery check, settings hint); snow follows the Snow lasts option only"
  ],
  "stats": null
 },
 {
  "v": "5.10.4",
  "title": "Easier to Read",
  "date": "2026-12-05",
  "sha": "f34549a",
  "prev": "e3eb3f0",
  "summary": "v5.10.4: snow pauses in Low Power Mode; MOS how-to guide and bigger tap targets; WINDS names the model and explains tapped boxes",
  "commits": 1,
  "items": [
   {
    "icon": "🔋",
    "title": "Snow saves battery",
    "desc": "Ongoing snow in the Christmas theme now pauses when your phone is in Low Power Mode or the battery is low, and comes back when it is not. The launch snow still plays."
   },
   {
    "icon": "❓",
    "title": "MOS how-to",
    "desc": "Tap ? next to the MOS title for a short guide to the strip: categories, LAMP vs NBM, Zulu and local hours, wind and precipitation rows. The blocks are bigger and easier to tap, the text is larger, and a missing precipitation value is shown hatched instead of as an empty bar."
   },
   {
    "icon": "🌬️",
    "title": "WINDS explained",
    "desc": "WINDS shows the full name of the chosen model under the model buttons, and tapping a dashed box tells you how far the models disagree there, in your units."
   }
  ],
  "notes": [
   "Snow: power check samples rAF twice for 1.5 s (below 36 fps = saving), then every 3 min and on return to the app; navigator.getBattery <= 20% and not charging also counts; ongoing snow and the 15 s burst skip while saving; launch snow unchanged; checks skipped under navigator.webdriver (tests stub rAF instead)",
   "MOS: GUIDES.mos guide + ? button in the head and a Help item (helpMos); cells 30 px, labels 10-11 px, period arrows 36 px; missing precip = hatched .mos-pna; clearer message when there is no MOS for an airport",
   "WINDS: model full name under the buttons; spread text in the chosen units; dashed-box title opens as a toast on tap (title tooltips do not show on touch); footer says how many boxes and to tap one"
  ],
  "stats": null
 },
 {
  "v": "5.10.3",
  "title": "Clearer Guidance",
  "date": "2026-12-05",
  "sha": "e3eb3f0",
  "prev": "0fdfc07",
  "summary": "v5.10.3: MOS follows your units and says when weather improves; trend gusts get their own row; model pressure no longer called QNH; snow always on",
  "commits": 1,
  "items": [
   {
    "icon": "📈",
    "title": "MOS reads better",
    "desc": "When it's IFR now and gets better later, MOS now says so (\"IFR now … → MVFR from 14Z\") and tells you until when a bad spell lasts. MOS uses your units from Settings (km/h, °F, metres, km) like the rest of the app, shows -- for a missing wind direction instead of VRB, and explains when the NBM cloud base and ceiling disagree."
   },
   {
    "icon": "🌬️",
    "title": "Trend labels",
    "desc": "On the 24H TREND the wind row shows the steady wind, and gusts get their own Gust row right under it, only for the hours with a gust (10 kt or more above the steady wind). The pressure row is the model's sea-level pressure, now labelled \"Model MSLP\" rather than QNH: it is not an altimeter setting. TREND and WINDS say when the data was downloaded."
   },
   {
    "icon": "❄️",
    "title": "Snow all season",
    "desc": "In the Christmas theme, snow now keeps falling for everyone. Prefer less? Settings → Theme → Snow lasts (launch only or 15 s)."
   }
  ],
  "notes": [
   "MOS summary: worst-now case says when it improves; worse-later case adds 'until HHZ' (first better hour)",
   "MOS units: wind via windSpeedNum/windUnitLabel, LAMP ceiling/vis bins in m/km tables (MOS_CIG_M, MOS_VIS_KM), NBM via formatAltDisplay, temperatures in the chosen unit from whole °F (no round trip), negative ranges '−1 to 0°C'",
   "NBM card: note when sky is broken/overcast with a base under the ceiling or no ceiling (NBM forecasts them separately; category still from the ceiling)",
   "_mosDir(null) = '--' (missing is not variable); MOS sub line no longer repeats the run time",
   "Trend: wind row = steady wind (colour = minimums check incl. gust and crosswind); new Gust row only when a gust counts (>= steady + 10 kt, as in trendWindAt), number on the gusting hour; MSLP (model) instead of QNH in the strip label and hour detail; age lines say 'downloaded'",
   "Snow: DEF.dur = 'always'; one-time switch efb_xmas_always_2026 sets dur 'always' on phones that saved another choice (other options kept); later choices stick",
   "Dashboard map window: map top from the bar's layout position (offsetTop + offsetHeight), not getBoundingClientRect, and re-measured after the open animation: measuring mid-slide left a ~14 px gap under the bar on slow phones"
  ],
  "stats": null
 },
 {
  "v": "5.10.2",
  "title": "Data Age",
  "date": "2026-12-05",
  "sha": "0fdfc07",
  "prev": "07b67e3",
  "summary": "v5.10.2: MOS, 24H TREND and WINDS show how old their data is, amber/red when stale",
  "commits": 1,
  "items": [
   {
    "icon": "🕒",
    "title": "How old is this?",
    "desc": "MOS, 24H TREND and WINDS now show their age at the top, like the METAR card: \"LAMP run 2100Z · 50m ago\", \"Model data · updated 12m ago\". The line turns amber when the data is getting old and red when it is stale, so you know to refresh."
   }
  ],
  "notes": [
   "setDataAge(id, ts, prefix, warnMin, badMin) + .data-age line; repainted every minute and on visibilitychange (display only, no network)",
   "MOS: age of the LAMP run (amber 3 h, red 6 h; NBM-only: NBM run, amber 10 h, red 16 h). 24H TREND: device fetch time of the Open-Meteo data (amber 1 h, red 3 h). WINDS: fetch time of the selected model (amber 1 h, red 3 h)"
  ],
  "stats": null
 },
 {
  "v": "5.10.1",
  "title": "MOS Fix",
  "date": "2026-12-05",
  "sha": "07b67e3",
  "prev": "759e0e6",
  "summary": "v5.10.1: MOS pane no longer turns into a dashboard card after switching airports",
  "commits": 1,
  "items": [
   {
    "icon": "🛠️",
    "title": "MOS stays put",
    "desc": "After switching to another airport, the MOS pane could show that airport's dashboard card instead of the MOS guidance, until the app was reopened. MOS now stays in place."
   }
  ],
  "notes": [
   "Cause: the MOS card stored its airport in data-icao, and renderMultiCard() replaced the first [data-icao=X] on the page, so a dashboard refresh swapped out #mosCard / #mosCard2",
   "Fix: MOS uses data-mos-icao; renderMultiCard() only matches .multi-card[data-icao=X] (as the error card already did). Regression test added"
  ],
  "stats": null
 },
 {
  "v": "5.10.0",
  "title": "MOS Guidance",
  "date": "2026-12-05",
  "sha": "759e0e6",
  "prev": "9fb7d67",
  "summary": "v5.10.0: MOS pill for US airports: GFS LAMP hourly + NBM next days, strip at a glance plus decoded periods",
  "commits": 1,
  "items": [
   {
    "icon": "📈",
    "title": "MOS Guidance (US)",
    "desc": "US airports get a new MOS pill in the Weather tab (METAR · TAF · MOS · 24H TREND · WINDS). At a glance: an hour-by-hour flight-category strip for the next 25 hours (GFS LAMP, updated every hour) labelled Today / Tomorrow, what to expect if precipitation occurs, wind, precipitation and lightning chances, and the next days from the National Blend of Models. Tap any block and the guidance for that time appears right under the strip, decoded: wind, visibility, ceiling, sky, temperature and dewpoint (‹ › steps through the periods). Handy at airports with no TAF. It's computer guidance, not an official forecast."
   }
  ],
  "notes": [
   "New api/mos.js: IEM mos.json (LAV + NBS) → compact hourly rows with flight category; Redis cache efb:mos:{ICAO} 30 min (6 h for 'none'); 404 outside the US",
   "Category tables from the LAMP card v2.7.0 and NBM text card v5.0 (CIG -88 = unlimited, VIS tenths of a mile)",
   "Weather tab: MOS pill + pane (#weather-mos-pane, #mosCard2), shown only for K***, P***, TJ**, TI** idents; classic TAF tab keeps #mosCard. One decoded card for the selected period under the strips (tap / ‹ ›); periods = runs of one flight category split evenly (≤6 h LAMP, ≤12 h NBM). Day labels by airport local date ('Fri UTC' until the offset is known). Cache key efb:mos2 (+ temp, dewpoint, sky)"
  ],
  "stats": null
 },
 {
  "v": "5.9.16",
  "title": "Snow After Launch",
  "date": "2026-12-05",
  "sha": "9fb7d67",
  "prev": "31682c4",
  "summary": "v5.9.16: Christmas snow keeps falling for 15 seconds after launch by default",
  "commits": 1,
  "items": [
   {
    "icon": "❄️",
    "title": "Snow After Launch",
    "desc": "With the Christmas theme, medium snow now keeps falling for 15 seconds after the launch screen. Change it in Settings → App Theme → Snow lasts. If you already picked a setting, yours is kept."
   }
  ],
  "notes": [
   "XMAS DEF.dur 'launch' → '15s' (snow stays 'medium'). Saved per-device choices in efb_xmas are kept"
  ],
  "stats": null
 },
 {
  "v": "5.9.15",
  "title": "Christmas Edition",
  "major": true,
  "date": "2026-12-05",
  "sha": "31682c4",
  "prev": "d885717",
  "summary": "v5.9.15: Christmas Edition: Christmas theme for everyone, snow options, snowball fight, decorations, full-height screen on iPhone",
  "commits": 1,
  "items": [
   {
    "icon": "🎄",
    "title": "Christmas Edition",
    "desc": "METAR GO is dressed for the season: evergreen and gold colours, snow on the launch screen and on top of each box. Everyone starts in the Christmas theme; you can change back to your original theme any time in Settings → App Theme. Flight-category colours are unchanged."
   },
   {
    "icon": "❄️",
    "title": "Snow Your Way",
    "desc": "Right under the theme in Settings are the Christmas options: how much it snows (Off / Light / Medium / Heavy), how long (launch only, 15 seconds, or always) and which decorations to show. ▶ Preview replays the launch screen."
   },
   {
    "icon": "⛄",
    "title": "Snowball Fight",
    "desc": "Two snowmen have a snowball fight on the launch screen and along the snowy ground at the bottom of the app: they wind up, throw, duck, score with a splat, and lose their hats."
   },
   {
    "icon": "🎅",
    "title": "Decorations",
    "desc": "A Santa hat on the logo, Christmas trees, bells and mistletoe, and twinkling string lights along the header. Each can be turned off in the Christmas options."
   },
   {
    "icon": "📱",
    "title": "Full-Height Screen on iPhone",
    "desc": "The status bar is now solid in your theme colour so the home-screen app fills the screen, without the empty strip at the bottom on recent iPhones. If you still see the strip, remove METAR GO from your Home Screen and add it again (iOS only picks this up when the app is added)."
   },
   {
    "icon": "🔢",
    "title": "Clearer Version Label",
    "desc": "The launch screen shows the version clearly (for example VERSION 5.9.15)."
   },
   {
    "icon": "🔑",
    "title": "Reinstall Helper",
    "desc": "Settings → Reinstalling the App has your app link, access code and backup code with Copy buttons, plus the steps to re-add the app to your Home Screen."
   }
  ],
  "notes": [
   "major: true → the update popup shows only this release (selectWhatsNewReleases); 5.9.9–5.9.14 stay in Version History",
   "Snowball fight rewritten: 6.4 s routine per snowman (miss + duck, hit with splat and hat, celebrate); right snowman mirrored with -4.8 s delay so throws alternate; same fight() on the launch screen (.xm-t-ls) and the in-app snowy ground (.xm-t-fl, lower arc); reduced motion: static",
   "index.html: apple-mobile-web-app-status-bar-style black-translucent → default (iOS 26 sizes black-translucent home-screen web apps one status-bar height short: WebKit bug 301108, unverified); new meta theme-color, set from the theme --bg in setTheme. Existing installs must be re-added to the Home Screen"
  ],
  "stats": null
 },
 {
  "v": "5.9.14",
  "title": "Snowy Ground Fix",
  "date": "2026-12-05",
  "sha": "d885717",
  "prev": "bc1b931",
  "summary": "v5.9.14: snowy ground, trees and snowmen back above the bottom strip on iPhone (they were cut off in 5.9.13)",
  "commits": 1,
  "items": [
   {
    "icon": "⛄",
    "title": "Snowmen Back in View",
    "desc": "On some iPhones the trees and snowmen at the bottom of the screen were cut off. They are back in full view, with a snowman in each corner."
   }
  ],
  "notes": [
   "Reverted the 5.9.13 measureGap / --xm-gap move: iOS (home-screen app) does not paint position:fixed content in the strip below the layout viewport, so the floor was clipped. Floor back at bottom: 0; launch screen back to 100% height. Two snowmen kept"
  ],
  "stats": null
 },
 {
  "v": "5.9.13",
  "title": "Lower Snowy Ground, Two Snowmen",
  "date": "2026-12-05",
  "sha": "bc1b931",
  "prev": "be51220",
  "summary": "v5.9.13: Christmas snowy ground moves into the empty strip at the bottom of some iPhones; a snowman in each corner",
  "commits": 1,
  "items": [
   {
    "icon": "⛄",
    "title": "Snowy Ground Lower Down",
    "desc": "On iPhones that leave an empty dark strip at the bottom of the home-screen app, the snowy ground, trees and snowmen now sit in that strip, so they take less room from the page. There is now a waving snowman in each corner."
   }
  ],
  "notes": [
   "index.html measureGap(): home-screen app only (navigator.standalone or display-mode standalone), --xm-gap = screen height − innerHeight when 1–120 px; .xm-floor bottom −gap (drift fill grows), #launchScreen height 100% + gap; content bottom padding reduced by the gap. Recomputed on resize/orientation change"
  ],
  "stats": null
 },
 {
  "v": "5.9.12",
  "title": "Christmas Background Fix",
  "date": "2026-12-05",
  "sha": "be51220",
  "prev": "3a3f049",
  "summary": "v5.9.12: fix the white page background on iPhone with the Christmas theme (back to evergreen)",
  "commits": 1,
  "items": [
   {
    "icon": "🎄",
    "title": "Evergreen Background Is Back",
    "desc": "On some iPhones the Christmas theme showed a white page background behind the cards. It is dark evergreen again, as before."
   }
  ],
  "notes": [
   "Removed html.xm-snowfloor (snow-coloured html background on phones, added in 5.9.11 for the strip below the layout viewport): iOS Safari showed it behind the whole page. Not reproducible in desktop Chromium/WebKit emulation"
  ],
  "stats": null
 },
 {
  "v": "5.9.11",
  "title": "Santa Hat & Snowy Ground",
  "date": "2026-12-04",
  "sha": "3a3f049",
  "prev": "6404e8b",
  "summary": "v5.9.11: Christmas theme for everyone (one-time switch with a note and Switch back); Christmas launch screen re-laid (Santa hat on the logo, trees and snowball fight on a snowy ground clear of the aircraft); snowy ground along the bottom of the app; livelier snowmen",
  "commits": 1,
  "items": [
   {
    "icon": "🎄",
    "title": "Christmas Theme for Everyone",
    "desc": "For the season, METAR GO has switched to the Christmas theme. You can change back to your original theme any time in Settings → App Theme (or tap Switch back on the note at the bottom of the screen). Right under the theme are the Christmas options: snow amount (Off / Light / Medium / Heavy), how long it snows (launch only, 15 seconds, or always) and which decorations to show (trees, snowmen, Santa hat, bells & mistletoe, string lights). The switch happens only once: if you change back, it stays changed on all your devices."
   },
   {
    "icon": "🎅",
    "title": "Santa Hat on the Logo",
    "desc": "With the Christmas theme, the M of METAR GO wears a Santa hat on the launch screen. The runway is now clear for the aircraft: the trees and snowmen moved down to a snowy ground at the bottom of the screen."
   },
   {
    "icon": "⛄",
    "title": "Livelier Snowball Fight",
    "desc": "The snowmen wind up and throw, lean into the throw, hop when they score, and get knocked back (hat flying) when they are hit, with a puff of snow."
   },
   {
    "icon": "🌨️",
    "title": "Snowy Ground in the App",
    "desc": "The empty strip at the bottom of the screen is now a snowy ground with trees and a waving snowman in the corners. It can overlap the very bottom of the page a little; scroll to see everything. Turn off trees and snowmen in Christmas options to remove it."
   },
   {
    "icon": "🔢",
    "title": "Simpler Version Label",
    "desc": "The launch screen now shows just the version number (for example VERSION 5.9.11)."
   }
  ],
  "notes": [
   "index.html XMAS engine: new art (hat, drift; snowman with separate .xm-arm/.xm-held/.xm-hat groups); decorateSplash wraps the M in .xm-m, adds .xm-ground (drift + trees + snowmen + throw tracks with .xm-poof) to #launchScreen; new option hat (default on)",
   "In-app .xm-floor (position fixed, z-index 1200: under ambient snow, the map window and modals) replaces the .xm-scene in the safety footer; body.xm-has-floor adds bottom padding so the last content scrolls clear",
   "html.xm-snowfloor paints the html background snow-coloured on phones (max-width 819px), for the strip below the layout viewport that some iPhones show",
   "Season switch: initTheme (app.js) sets the theme to christmas once when the synced flag efb_xmas_switch_2026 is missing and saves {from, at}; synced (SYNC_KEYS) so another device updating later does not switch again; cloud restore runs before initTheme. Note (.xm-note, z-index 1250, under What's New) offers Keep / Switch back / Open Christmas options (Settings tab, scrolls to #xmasOptions) and mentions the options; not shown on a brand-new install. Launch screen is Christmas until the flag exists",
   "Snowball cycle 3.2 s: left throws at 0 %, ball lands at 30 %; the right snowman runs the same keyframes mirrored with -1.6 s delay; reduced motion: everything static, no ball"
  ],
  "stats": null
 },
 {
  "v": "5.9.10",
  "title": "Christmas Options: Snow & Decorations",
  "date": "2026-12-04",
  "sha": "6404e8b",
  "prev": "f539198",
  "summary": "v5.9.10: Christmas theme options: snow amount and duration, decorations (trees, snowball fight, bells & mistletoe, string lights), launch-screen preview",
  "commits": 1,
  "items": [
   {
    "icon": "❄️",
    "title": "Snow Your Way",
    "desc": "With the Christmas theme on, Settings shows extra options: snow Off / Light / Medium / Heavy, and whether it snows on the launch screen only, for 15 seconds after launch, or always (a lighter snowfall over the app)."
   },
   {
    "icon": "⛄",
    "title": "Decorations",
    "desc": "Christmas trees by the runway, two snowmen having a snowball fight, bells and mistletoe swinging at the top of the launch screen, twinkling string lights along the header and a little winter scene at the bottom of each page. Each can be turned off, and ▶ Preview replays the launch screen. Decorations never sit on top of weather data."
   },
   {
    "icon": "🔢",
    "title": "Readable Version on Launch",
    "desc": "The version label on the launch screen is now light text in a small pill instead of near-black on black, so you can see which version you are running."
   }
  ],
  "notes": [
   "index.html inline XMAS engine: options in localStorage efb_xmas (device-only, not synced); splash counts 0/30/70/140, ambient 0/12/24/44 (z-index 1300, under modals and the map window); SVG art for tree, snowman, bells, mistletoe",
   "Launch decorations in .launch-aircraft-wrap behind the aircraft; snowball arcs with per-keyframe easing; in-app lights on the .top-bar edge and a scene inside .safety-footer (inside, so the tablet grid keeps it at the bottom)",
   "app.js setTheme → XMAS.onThemePicked; dismissSplash → XMAS.afterSplash; leaving the theme removes all decorations and snow; reduced motion: no snow, swing, twinkle or snowball",
   "Smoke test: default decorations, option changes, ongoing snow count, cleanup on theme change, launch screen honours saved options"
  ],
  "stats": null
 },
 {
  "v": "5.9.9",
  "title": "Christmas Theme",
  "date": "2026-12-04",
  "sha": "f539198",
  "prev": "e174b07",
  "summary": "v5.9.9: 🎄 Christmas theme: evergreen and gold palette, snow falling on the launch screen, snow resting on top of each box; flight-category colours unchanged",
  "commits": 1,
  "items": [
   {
    "icon": "🎄",
    "title": "Christmas Theme",
    "desc": "Settings → App Theme → 🎄 Christmas. An evergreen night with warm white text and gold accents, snow falling on the launch screen, and snow resting on top of each box. Flight-category colours (VFR/MVFR/IFR/LIFR) stay standard. No falling snow when Reduce Motion is on."
   }
  ],
  "notes": [
   "styles.css body.theme-christmas palette (accent #d9b45a; --success/--danger/--mvfr/--lifr unchanged); snow cap = repeat-x SVG background layer on cards (!important over the glass-card background; no layout change, no pseudo-elements); html background themed",
   "index.html: inline letItSnow(host, count, ms) right after the launch screen: reads efb_theme synchronously so snow starts with the splash; flakes removed when the splash finishes; short flurry when the theme is picked in Settings; prefers-reduced-motion → none",
   "app.js THEME_CLASSES/THEME_SWATCH_COLORS + christmas; smoke test for snow, caps, category colours and reduced motion"
  ],
  "stats": null
 },
 {
  "v": "5.9.8",
  "title": "Data Accuracy Fixes from Code Review",
  "date": "2026-12-04",
  "sha": "e174b07",
  "prev": "3a6eedf",
  "summary": "v5.9.8: review fixes: 0 °C no longer becomes 15 °C in PA/DA/ISA; missing temperature/QNH shown as —; wind speeds in m/s or km/h converted to kt in the crosscheck, route brief and Go/No-Go; TAF detail card shows only what the group states; AVWX key handling survives Redis errors and benches revoked keys; dead FB winds link removed",
  "commits": 1,
  "items": [
   {
    "icon": "🌡️",
    "title": "Density Altitude at 0 °C Fixed",
    "desc": "A METAR temperature of exactly 0 °C was treated as 15 °C, making density altitude about 1,800 ft too high. Now uses the real value. If the METAR has no temperature or altimeter setting, PA / DA / ISA show — instead of a standard-atmosphere guess."
   },
   {
    "icon": "💨",
    "title": "Wind Units in Checks",
    "desc": "Winds reported in m/s or km/h are now converted to knots in the TAF-vs-METAR crosscheck, the route brief and Go/No-Go, so crosswind and gust limits trigger correctly."
   },
   {
    "icon": "📋",
    "title": "TAF Period Card: No Invented Values",
    "desc": "Tapping a TEMPO/BECMG period showed P6SM, SKC and 0 kt for anything the group did not mention. It now says \"No change\" (or CAVOK / NSC / NSW when stated), and VV/// no longer breaks the card."
   }
  ],
  "notes": [
   "core.js currentMetar: temp/alt null when not reported (was || 15 / || 1013); _getAtmoNumbers(st) returns pa/da/isaDev null; INFO cards show — with a reason tooltip; detail sheets toast instead of opening",
   "windToKt accepts m_s, m/s, mps, km_h, km/h, kph, kmh, mph; used in the crosscheck (app.js), _metarCond (route brief/Go-No-Go) and _tafOwn (TAF winds; buildGoNoGoTimeline opts.windUnits)",
   "showTafDetail: omitted wind/vis/cloud = No change; CAVOK/NSC/SKC/NSW from the raw group; null cloud altitude → ///; renderMetar ceiling text handles VV///",
   "api/weather.js: key usage reads/writes and the round-robin pointer degrade on Redis errors (were 500s, and a failed usage write after a good AVWX answer burned the other keys); 401/403 keys benched for the day like 429; AVWX body read inside the 9 s timeout, invalid JSON → 502; AWC record pick = newest obsTime",
   "api/awos-live.js: 5xx/429 from the AWOS site = unknown (1 h retry), not 'no AWOS' for 3 days",
   "tools-extension.js: removed 'Winds / Temps Aloft (FB)' link (AWC discontinued the tables, NWS SCN26-47)",
   "Tests: API 37 (Redis-down key bookkeeping, revoked key benched), smoke 32 (data honesty)"
  ],
  "stats": null
 },
 {
  "v": "5.9.7",
  "title": "Faster Winds Aloft",
  "date": "2026-12-04",
  "sha": "3a6eedf",
  "prev": "5fdf3a1",
  "summary": "v5.9.7: winds-aloft data loads alongside the 24H trend instead of after it, and is kept on the device so the WINDS table and trend rows appear at once on the next app open",
  "commits": 1,
  "items": [
   {
    "icon": "⚡",
    "title": "Faster Winds Aloft",
    "desc": "Winds aloft now download at the same time as the 24H trend instead of waiting for it, and the last data is kept on your device: reopening the app within 30 minutes shows the WINDS table and the trend's 3k/6k/12k rows straight away without downloading again. Data up to 3 hours old is shown, with its update time, while the new data loads."
   }
  ],
  "notes": [
   "core.js fetchMeteogram(): starts ensureWindsGrid(false, bg) in parallel (was triggered by _meteoApply → renderWindsAloftTable after the trend download)",
   "Device copy per model+airport in localStorage efb_wacache_<model>_<ICAO|lat|lon> (newest 12 kept; not in SYNC_KEYS): fresh < 30 min → no request; < 3 h → shown while refreshing",
   "One request per airport+model at a time (_waMainTag): opening WINDS while the background load runs no longer starts a second request; a result for a model switched away from is kept; background retry throttle is per airport (an airport change within a minute no longer skipped the load)",
   "Measured (local, mocked API): trend rows filled 0.75 s after launch (was 1.09 s); reopen shows the table with 0 winds requests"
  ],
  "stats": null
 },
 {
  "v": "5.9.6",
  "title": "Official AIP Links for the EVA Air Network",
  "date": "2026-12-04",
  "sha": "5fdf3a1",
  "prev": "84530b0",
  "summary": "v5.9.6: INFO Publications & Charts links the official AIP portal for 14 more countries/regions on the EVA Air network (Hong Kong, Macao, Singapore, Thailand, Malaysia, Philippines, UK, France, Austria, Germany, Czech Republic, Turkey, Canada, Australia)",
  "commits": 1,
  "items": [
   {
    "icon": "📘",
    "title": "More Official AIP Links",
    "desc": "Publications & Charts now opens the official AIP for airports in Hong Kong, Macao, Singapore, Thailand, Malaysia, the Philippines, the UK, France, Austria, Germany, the Czech Republic, Turkey, Canada and Australia, with a short hint to reach the AD 2 page. Portals that need a sign-in say so. Other countries keep the web-search link."
   }
  ],
  "notes": [
   "core.js AIP_PORTALS: landing pages only (dated AIRAC folders change), each checked from the build environment in Dec 2026; login:true → 'Sign-in required' in the row; aipPortalFor() tries the 2-letter ICAO prefix, then 1 letter (C = Canada, Y = Australia)",
   "Not added (sites unreachable from our checks): Japan, Korea, Vietnam, Indonesia, Netherlands, Italy, China; they keep the search link"
  ],
  "stats": null
 },
 {
  "v": "5.9.5",
  "title": "Magnetic Variation Fixed (Crosswinds Now Magnetic)",
  "date": "2026-12-04",
  "sha": "84530b0",
  "prev": "a84d2f7",
  "summary": "v5.9.5: station data from AVWX now carries magnetic variation (from aviationweather.gov's airport record), so the INFO card and runway crosswinds use it",
  "commits": 1,
  "items": [
   {
    "icon": "🧭",
    "title": "Magnetic Variation Fixed",
    "desc": "Mag Variation showed \"Not published\" for every airport, and runway headwind/crosswind used the TRUE wind against magnetic runways. The airport data now includes the published variation (e.g. KMHR 13° E, RCTP 4° W), so the INFO card and the wind components are correct."
   }
  ],
  "notes": [
   "api/weather.js addMagVar(): AVWX station responses (fresh and shared-cache hits) get magnetic_variation from the AWC airport record; value cached 7 days per airport (efb:awc:magdec:<ICAO>, 'none' when AWC has none → null); AWC failure leaves it unset so a later request retries",
   "Client: a cached station copy without the magnetic_variation field is refetched once (it was kept 7 days)"
  ],
  "stats": null
 },
 {
  "v": "5.9.4",
  "title": "Airport Publications & Variation, Smoother Take-off",
  "date": "2026-12-04",
  "sha": "a84d2f7",
  "prev": "bf22d25",
  "summary": "v5.9.4: INFO tab Mag Variation card and Publications & Charts (FAA Chart Supplement / d-TPP / 5010 for the cycle in force; official AIP elsewhere); splash plane motion no longer stutters",
  "commits": 1,
  "items": [
   {
    "icon": "📘",
    "title": "Publications & Charts",
    "desc": "The INFO tab now links to the official documents for the airport. US airports: the current FAA Chart Supplement (A/FD) pages, the FAA charts (airport diagram, approaches, departures) and the FAA airport data page, always for the cycle in force. Elsewhere: the country's official AIP where stored (Taiwan eAIP for RC airports), plus a search for it."
   },
   {
    "icon": "🧭",
    "title": "Magnetic Variation",
    "desc": "A Mag Variation card on the INFO tab shows the airport's variation (e.g. RCTP 4° W, KSFO 14° E). If none is published it says so, because crosswinds then use the true wind."
   },
   {
    "icon": "🛫",
    "title": "Smoother Take-off Animation",
    "desc": "The aircraft on the opening screen now moves smoothly instead of in tiny jerks."
   }
  ],
  "notes": [
   "airacAt(): 28-day AIRAC grid from 0901Z 29 Oct 2026 (2611), numbered within the year; chartSupplementAt(): every second cycle. Checked against faa.gov (2612 / 2611) and the Taiwan eAIP amendment dates",
   "FAA links: dafd/search/results/?cycle=<CS>&ident=<FAA id>, dtpp/search/results/?cycle=<AIRAC>&ident=<FAA id> (3-letter id; KSFO→SFO, PANC→ANC), nfdc airportDisplay.jsp; checked for KMHR, PANC, PHNL",
   "AIP_PORTALS table by ICAO prefix (RC → ais.caa.gov.tw/eaip/; deep links are not stable there: folder per amendment); otherwise a web search for '<country> eAIP AD 2 <ICAO>'",
   "Splash aircraft: animation-timing-function linear — the 1%-step keyframes already hold the speed-up; the previous ease curve was applied to every step (frame-to-frame speed change 0.67 → 0.04 of mean speed)"
  ],
  "stats": null
 },
 {
  "v": "5.9.3",
  "title": "Smoother Map & Launch, Trend Winds Match the WINDS Table",
  "date": "2026-12-04",
  "sha": "bf22d25",
  "prev": "971fd4b",
  "summary": "v5.9.3: dashboard map window slides/fades open and closed; splash cross-fades into the app; 24H trend winds aloft = WINDS data at 3,000/6,000/12,000 ft",
  "commits": 1,
  "items": [
   {
    "icon": "🗺️",
    "title": "Smoother Map Window",
    "desc": "Tapping Map on the dashboard now glides the map window up into place while the header fades away, and ✕ Close slides it back down, instead of snapping."
   },
   {
    "icon": "🛫",
    "title": "Smoother Launch",
    "desc": "The opening screen now cross-fades into the app (it used to cut off half-way through its fade). The aircraft starts rolling sooner and the name appears earlier."
   },
   {
    "icon": "🌬️",
    "title": "Trend Winds Match WINDS",
    "desc": "The winds-aloft rows under the 24H trend now show 3,000, 6,000 and 12,000 ft using the same model and numbers as the WINDS table, with a WINDS › button for the full table. The hour detail sheet uses the same data."
   }
  ],
  "notes": [
   "mapFullscreen: Web Animations on #multiMap/#mapCtlRow (translateY+scale+opacity, 300 ms in / 190 ms out); mapFsClose() for ✕ and Escape plays the close first; header fades (opacity + delayed visibility); prefers-reduced-motion skips",
   "dismissSplash: removed on animationend (900 ms fallback) instead of at 420 ms of an 800 ms fade; 600 ms fade; body.app-reveal fades the header/content in; plane delay 0.4→0.15 s, title 1.8→0.45 s; minimum splash unchanged (800 ms)",
   "renderWindsAloftTable + showWindsAloftModal read waAloftAt() (WINDS data, chosen model, matched by hour); WINDS request adds past_hours=6, columns start at the current hour; background load (chosen model only, once a minute at most on failure); views refresh after each WINDS render",
   "Trend icing note follows the WINDS rule (0 to −20 °C and humidity ≥ 85%)"
  ],
  "stats": null
 },
 {
  "v": "5.9.2",
  "title": "Winds Aloft You Can Check: Model Switch, Freezing Level & Icing",
  "date": "2026-12-03",
  "sha": "971fd4b",
  "prev": "16c7934",
  "summary": "v5.9.2: WINDS model switch (Auto/GFS/ECMWF/ICON) with a disagreement flag, 0°C freezing-level row, ❄ moist-icing marker, Sources & method notes",
  "commits": 1,
  "items": [
   {
    "icon": "🔀",
    "title": "Compare Forecast Models",
    "desc": "Buttons above the WINDS table switch between Auto (in the US the 3 km HRRR, then GFS), GFS, ECMWF and ICON. All four load together, and a dashed box marks any altitude and time where they disagree by more than 15 kt."
   },
   {
    "icon": "🧊",
    "title": "Freezing Level & Icing",
    "desc": "A new 0°C LVL row shows the freezing level for each time. ❄ marks boxes between 0 and −20 °C where the air is also moist (humidity 85%+), so icing is possible. A rough guide, not an icing forecast."
   },
   {
    "icon": "📖",
    "title": "Sources & Method",
    "desc": "Under the table: where the numbers come from, which model is showing, when it was downloaded, how it is calculated, and why other apps such as ForeFlight can show different values."
   }
  ],
  "notes": [
   "One Open-Meteo request per model (models=<id>, single-model key format); chosen model first, the other three in the background; per-model 30-min cache; switch is instant once loaded; choice saved in localStorage efb_wa_model",
   "Agreement = largest pairwise u/v vector difference across loaded models at the same time/altitude; > 15 kt → td.wa-unc (dashed) with a tooltip",
   "relative_humidity_XhPa added; on HTTP 400 the request is repeated without humidity (no ❄)",
   "freezingLevelAt(): lowest 0 °C crossing above the field from the level temperatures, nearest 100 ft; SFC when the lowest level above the field is ≤ 0 °C"
  ],
  "stats": null
 },
 {
  "v": "5.9.1",
  "title": "Scrollable Winds Table, Webcams Link & Tidier History",
  "date": "2026-12-03",
  "sha": "16c7934",
  "prev": "edab6df",
  "summary": "v5.9.1: WINDS table scrolls sideways (‹ › buttons); Version History grouped by version with plain titles; webcams moved to the dashboard map bar",
  "commits": 5,
  "items": [
   {
    "icon": "↔️",
    "title": "Scroll the Winds Table",
    "desc": "Swiping on the WINDS table now scrolls to later times instead of switching tabs. Use the ‹ › buttons above it too; a fade shows when there are more columns."
   },
   {
    "icon": "🗂️",
    "title": "Tidier Version History",
    "desc": "Version History in Help is now grouped by version (5.9, 5.8, 5.7 …), each with a short name and highlights. Tap a version to see its individual updates."
   },
   {
    "icon": "📷",
    "title": "Webcams on the Dashboard Map",
    "desc": "The WEBCAMS mode is gone from the Map tab. Instead, 📷 Webcams ↗ sits next to AWC GFA on the Dashboard and opens the FAA Weather Cams map centred on the area your dashboard map shows."
   }
  ],
  "notes": [
   "Tab-swipe handler ignores touches on .wa-scroll; ‹ › scroll one screenful, disabled at the ends; scroll position kept on re-render",
   "releases.js: plain-English title per release + RELEASE_GROUPS (name + highlights per minor); grouped view, flat list when searching; developer summary moved under technical notes",
   "Map tab WEBCAMS mode + #mapCamsPanel removed (setMapMode('cams') falls back to weather); #dashCamsBtn link builds weathercams.faa.gov/map/<bbox> from the dashboard map bounds, else the loaded airport ±0.6°/0.3°, else the US map"
  ],
  "stats": null
 },
 {
  "v": "5.9.0",
  "title": "Winds Aloft Table",
  "date": "2026-12-03",
  "sha": "edab6df",
  "prev": "241862f",
  "summary": "v5.9.0: WINDS pane — winds & temps aloft table, 3,000 ft to FL390, next 24 h",
  "commits": 1,
  "items": [
   {
    "icon": "🌬️",
    "title": "Winds Aloft Table",
    "desc": "New WINDS button in the Weather tab: wind and temperature from 3,000 ft to FL390, now and every 3 hours for the next 24 hours — like the ForeFlight winds table. Shading shows strong winds; amber temperatures mean icing is possible in cloud. Tap a time for the hour detail."
   }
  ],
  "notes": [
   "Open-Meteo pressure levels 1000–150 hPa (wind, temp, geopotential height), fetched only when WINDS opens, cached 30 min per airport",
   "Interpolated in height to 3/6/9/12k ft and FL180/240/300/340/390; wind as u/v vectors; blank below the lowest level or within 1,500 ft of the field; under 5 kt = LT VAR; direction rounded to 10°",
   "Follows the Settings units (speed, temperature, altitude); guide (?) and Help entry"
  ],
  "stats": null
 },
 {
  "v": "5.8.2",
  "title": "Map Window Fix",
  "date": "2026-12-03",
  "sha": "241862f",
  "prev": "db07a7d",
  "summary": "v5.8.2: phone map window no longer covered by the header on the home-screen app",
  "commits": 1,
  "items": [
   {
    "icon": "🗺",
    "title": "Map Window Fix",
    "desc": "On the iPhone home-screen app, the header no longer covers the top of the map window, so Close, Forecast, Route and AWC GFA are always visible and the map reaches the bottom of the screen."
   }
  ],
  "notes": [
   "While open, #mapCtlRow, #multiMap and #routePanel are moved under <body> (comment placeholders restore them on close), escaping #content-scroll and the glass header's backdrop-filter layers",
   "Header (.top-bar, .quick-select-row, .tabs) hidden while the window is open"
  ],
  "stats": null
 },
 {
  "v": "5.8.1",
  "title": "Map Opens in Its Own Window",
  "date": "2026-12-03",
  "sha": "db07a7d",
  "prev": "45001ba",
  "summary": "v5.8.1: on phones the dashboard Map pill opens the map as a full-screen window",
  "commits": 1,
  "items": [
   {
    "icon": "🗺",
    "title": "Map Opens in Its Own Window",
    "desc": "On iPhone, tapping Map on the Dashboard now opens the map full screen, with Forecast, Route, ? and AWC GFA in the bar at the top. Tap ✕ Close to go back to the Grid. iPad is unchanged."
   }
  ],
  "notes": [
   "Phones (<820px): setDashView('map') calls mapFullscreen(true); closing (✕, tab change, Escape) returns to Grid; getDashView() reports 'map' only while the window is open, and the phone never saves efb_dash_view",
   "⤢ Full button replaced by a ✕ Close button shown only in the window; widening past 820px keeps the map inline"
  ],
  "stats": null
 },
 {
  "v": "5.8.0",
  "title": "Full-Screen Map & Est. Category",
  "date": "2026-12-03",
  "sha": "45001ba",
  "prev": "423d951",
  "summary": "v5.8.0: full-screen dashboard map, 'Est. category' trend label, UTC badge fix",
  "commits": 2,
  "items": [
   {
    "icon": "🏷️",
    "title": "Clearer Trend Label",
    "desc": "In the 24H trend, the Model cat strip is now called Est. category, because it is an estimate from a computer model, not a forecast. The flag now reads ⚠ worse than TAF."
   },
   {
    "icon": "⤢",
    "title": "Full-Screen Dashboard Map",
    "desc": "On iPhone, the dashboard map can fill the screen — no more scrolling to see the whole map. Forecast and Route still work. Tap ✕ Close to go back."
   },
   {
    "icon": "🕒",
    "title": "Tidier Header",
    "desc": "The UTC clock badge no longer wraps its time-zone label (e.g. UTC−8) onto two lines, and the forecast step buttons now have distinct ⏮ ▶ ⏭ icons."
   }
  ],
  "notes": [
   "Strip label, hour-detail line ('Est. VFR'), and the trend guide / Help text renamed",
   "mapFullscreen(): toolbar becomes a fixed top bar, #multiMap fixed below it (position:fixed !important beats Leaflet's inline position:relative); exits on ✕, Grid, tab change, Escape, or width ≥820px; button hidden at ≥820px",
   "Full screen lifts contain/transform on #tab-dashboard and its slide-in animation on children (both would trap position:fixed)",
   ".badge-time-offset nowrap 10px; badge flex-shrink:0; prev/next time-bar icons are bar+triangle SVGs"
  ],
  "stats": null
 },
 {
  "v": "5.7.32",
  "title": "One Tap to AWC Graphical Forecasts",
  "date": "2026-12-03",
  "sha": "423d951",
  "prev": "9f1e73c",
  "summary": "v5.7.32: dashboard AWC button opens Graphical Forecasts directly",
  "commits": 1,
  "items": [
   {
    "icon": "🗺️",
    "title": "One Tap to AWC Graphical Forecasts",
    "desc": "On the dashboard, 🗺️ AWC GFA now opens the Aviation Weather Center Graphical Forecasts directly. The 🌐 AWC list on the METAR tab and route briefing is unchanged."
   }
  ],
  "notes": [
   "Dashboard toolbar: #dashAwcBtn is a direct link to aviationweather.gov/gfa/ (new tab) instead of the AWC sheet"
  ],
  "stats": null
 },
 {
  "v": "5.7.31",
  "title": "AWC Quick Links",
  "date": "2026-12-03",
  "sha": "9f1e73c",
  "prev": "bcff818",
  "summary": "v5.7.31: AWC quick links, clear errors for unknown codes, bigger small text",
  "commits": 3,
  "items": [
   {
    "icon": "🌐",
    "title": "AWC Quick Links",
    "desc": "A new 🌐 AWC button on the METAR tab, the dashboard and the route briefing opens aviationweather.gov: the airport's METAR & TAF, the SIGMET / AIRMET map and Graphical Forecasts."
   },
   {
    "icon": "❓",
    "title": "Clear Message for Unknown Codes",
    "desc": "A code that isn't found now shows one clear message, and the previous airport's weather no longer stays on screen. Small labels are bigger and easier to read."
   }
  ],
  "notes": [
   "Unknown station: every pane cleared (runway wind shows 'No wind data', not calm), one banner on METAR/WEATHER, code removed from history, last good airport restored",
   "Station with no METAR: METAR panes cleared, station info kept",
   "iPad route panel bottom-anchored, sized to content (max 60vh)",
   "Text: trend rows 8→10px (wind value every 2nd hour), chart labels 11px, category bar labels 7→10px, UTC badge and card age 9→11px; chart 'Tap for detail' overlay removed",
   "Tools card shows the real tool count; no What's New over the welcome guide for new users; METAR wraps between groups; one SVG icon set for the forecast controls"
  ],
  "stats": null
 },
 {
  "v": "5.7.30",
  "title": "Fold Away the Route Panel",
  "date": "2026-12-03",
  "sha": "bcff818",
  "prev": "3206235",
  "summary": "v5.7.30: collapsible route briefing",
  "commits": 1,
  "items": [
   {
    "icon": "🧭",
    "title": "Fold Away the Route Panel",
    "desc": "Tap ▾ on the route briefing to shrink it to a slim bar showing the route and its verdict, so you can move around the map. Tap the bar to open it again."
   }
  ],
  "notes": [
   "Route sheet ▾ collapses to a one-line bar (stops + overall verdict, ▴ expand, ✕ close); the route stays drawn and active",
   "A new route always opens expanded"
  ],
  "stats": null
 },
 {
  "v": "5.7.29",
  "title": "Map Opens on Your Airport",
  "date": "2026-12-03",
  "sha": "3206235",
  "prev": "92c8787",
  "summary": "v5.7.29: map opens on your airport, forecast slider on top, how-to guides",
  "commits": 1,
  "items": [
   {
    "icon": "📍",
    "title": "Map Opens on Your Airport",
    "desc": "The dashboard map now centres on your default airport. The forecast slider sits on top of the map behind a ⏱ Forecast button next to Grid/Map, and new ? buttons explain the map and the 24H trend."
   }
  ],
  "notes": [
   "Dashboard map: _dashDefaultAirport() falls back to the saved efb_default_station when the settings input is not filled yet; _centerMultiMap resolves coordinates with getAirportCoords (built-in DB, saved coordinates, loaded station) at zoom 7",
   "If the default airport's coordinates arrive after the map opened (station lookup, loadData), the map centres on it once unless the user already panned or zoomed (Leaflet dragstart/zoomstart outside programmatic moves)",
   "Forecast slider is a translucent overlay at the top of the map, toggled by a ⏱ Forecast button next to Grid/Map (state kept in efb_map_forecast_open); closing it returns the map to NOW; the Route button moved next to it and opening Route collapses the overlay",
   "New GUIDES object in core.js holds the how-to texts used by both the ? sheets (map, 24H trend) and the Help entries (Map forecast slider, Route briefing, 24H Trend)"
  ],
  "stats": null
 },
 {
  "v": "5.7.28",
  "title": "Forecast Slider & Route Briefing",
  "date": "2026-12-03",
  "sha": "92c8787",
  "prev": "6143d33",
  "summary": "v5.7.28: map forecast slider and route briefing",
  "commits": 1,
  "items": [
   {
    "icon": "🗺️",
    "title": "Forecast Slider & Route Briefing",
    "desc": "Slide the dashboard map through the next 12 hours to see VFR/IFR changes from each TAF (model estimate for airports without one), and plan a 2–5 stop route with each airport checked at its ETA."
   }
  ],
  "notes": [
   "Dashboard map: time slider NOW to +12 h in 30-minute steps (mapCategoryAt: METAR at NOW, then TAF base state, then Open-Meteo model, else no data); TEMPO/INTER/PROB groups that are worse show a ring and a T",
   "Model estimates come from one Open-Meteo multi-location request (cached 30 min per airport set) and only for airports whose TAF does not cover the range; missing TAFs are fetched lazily when the slider first moves; moving the slider never refetches METARs or recentres the map",
   "Route briefing: 2-5 stops, departure + total time split by great-circle distance (legs editable), each stop coloured and judged at its own ETA against your minimums; last route kept on the device (efb_route_last)",
   "core.js: TAF period field extraction and inheritance factored out of buildGoNoGoTimeline (_tafOwn/_tafMerge) and reused by the new tafStateAt"
  ],
  "stats": null
 },
 {
  "v": "5.7.27",
  "title": "Clearer Top Bar on iPad",
  "date": "2026-12-03",
  "sha": "6143d33",
  "prev": "b8bf2aa",
  "summary": "v5.7.27: iPad top bar clears the status bar",
  "commits": 1,
  "items": [
   {
    "icon": "📱",
    "title": "Clearer Top Bar on iPad",
    "desc": "On iPad the search bar and clock now sit below the status bar too, out of the blurred area — the same fix iPhone got in v5.7.21."
   }
  ],
  "notes": [
   "Tablet layouts (>= 820, 1100, 1400 px) set their own body padding, overriding the safe-area + --top-gap spacing from v5.7.21",
   "Body padding-top and the sticky side menu now use max(base, safe-area-inset-top + --top-gap) at every width; left/right safe areas respected on tablets"
  ],
  "stats": null
 },
 {
  "v": "5.7.26",
  "title": "24H Trend Recovers on Its Own",
  "date": "2026-12-03",
  "sha": "b8bf2aa",
  "prev": "3b5407a",
  "summary": "v5.7.26: 24H trend never gets stuck; always fresh model data",
  "commits": 1,
  "items": [
   {
    "icon": "🔁",
    "title": "24H Trend Recovers on Its Own",
    "desc": "If the trend can't load (for example right after opening the app), it now retries automatically and shows a Retry button instead of staying on \"Select Airport\". Model data is also always fresh instead of being reused until the next update."
   }
  ],
  "notes": [
   "Failure path showed its message only in the TAF tab's chart; the 24H TREND pane stayed on 'Select Airport' with no retry",
   "One automatic retry after 2 s, then an error with a Retry button in both chart areas; opening the 24H TREND pane retries when no data is loaded",
   "Service worker no longer intercepts cross-origin live data (Open-Meteo, aviationweather.gov): it had stored Open-Meteo responses in the static cache and could serve the same model run until the next app version (verified)"
  ],
  "stats": null
 },
 {
  "v": "5.7.25",
  "title": "Faster 24H Trend",
  "date": "2026-12-03",
  "sha": "3b5407a",
  "prev": "691fadf",
  "summary": "v5.7.25: faster 24H trend",
  "commits": 1,
  "items": [
   {
    "icon": "⚡",
    "title": "Faster 24H Trend",
    "desc": "The 24H trend now starts loading straight away instead of waiting for airport details, past observations load at the same time, and reopening an airport shows the chart instantly from your device."
   }
  ],
  "notes": [
   "Meteogram starts with coordinates from the built-in airport list / saved coordinates before the station request; falls back to station coordinates",
   "obs-history fetched in parallel with Open-Meteo instead of after it",
   "Last model run per location cached on device: 20 min served without a request, up to 3 h shown while refreshing; max 6 locations",
   "Request token so a slow response for a previous airport can't overwrite the current one",
   "Measured with a 2 s station response: first open 2.29 s -> 0.15 s, reopen 2.20 s -> instant"
  ],
  "stats": null
 },
 {
  "v": "5.7.24",
  "title": "Whole Forecast at a Glance",
  "date": "2026-12-03",
  "sha": "691fadf",
  "prev": "c1bd6f2",
  "summary": "v5.7.24: Go/No-Go strip fits the screen",
  "commits": 1,
  "items": [
   {
    "icon": "🚦",
    "title": "Whole Forecast at a Glance",
    "desc": "The Go / No-Go timeline now fits every forecast hour across the screen — no more hours cut off on the right — with hour labels, a day marker and a bracket under your planned window."
   }
  ],
  "notes": [
   "Hour tiles (34 px each, horizontal scroll) replaced by a fit-to-width grid of colour bars; labels every 3 h (6 h for TAFs over 24 h); white day marker at local midnight; accent bracket under the planned window",
   "Smoke test: 30-hour TAF renders with no bar past the card and no horizontal page scroll"
  ],
  "stats": null
 },
 {
  "v": "5.7.23",
  "title": "AWC Data Beta",
  "date": "2026-12-02",
  "sha": "c1bd6f2",
  "prev": "d1538fa",
  "summary": "v5.7.23: AWC data source beta (per user)",
  "commits": 1,
  "items": [
   {
    "icon": "🧪",
    "title": "AWC Data Beta",
    "desc": "Selected users can get METAR, TAF and airport data from aviationweather.gov instead of AVWX — one request for the whole dashboard and real runway headings. Falls back to AVWX automatically."
   }
  ],
  "notes": [
   "api/weather.js: per-user data_source 'awc' serves metar/taf/station from aviationweather.gov, converted to the AVWX JSON shape by awcMetarToAvwx / awcTafToAvwx / awcAirportToAvwx; shared cache efb:awc:{type}:{ICAO} (METAR 120 s, TAF 300 s, station 7 d); any AWC error, timeout or empty result falls back to AVWX; X-Wx-Source header; global AWC budget of 80 requests/min",
   "New type=metar_batch (up to 40 ICAOs, AWC users only): one AWC request and one hourly-limit unit for the whole dashboard",
   "api/access.js and admin.html: per-user Data source (AVWX / AWC beta) on create and edit, AWC call count in the user list; api/my-usage.js returns data_source and daily.awc",
   "runwayHeadingFor(): uses the real true runway heading from station data when it agrees with the runway number within 15 deg, otherwise number x 10 as before; wind rose, runway list, best-runway pick and minimums now share it",
   "refreshMultiData() pre-fills the per-airport METAR cache from one metar_batch call for AWC users; My API Usage shows the data source and AWC calls"
  ],
  "stats": null
 },
 {
  "v": "5.7.22",
  "title": "One Admin Console",
  "date": "2026-12-02",
  "sha": "d1538fa",
  "prev": "ecbe064",
  "summary": "v5.7.22: one admin console",
  "commits": 1,
  "items": [
   {
    "icon": "🛡️",
    "title": "One Admin Console",
    "desc": "API usage in Settings now shows your own usage; user management and API stats live only in the Admin Console, which also gained an events log."
   }
  ],
  "notes": [
   "Removed the duplicate in-app admin console (users, stats, tool-visibility editor, events) from core.js; admin.html is the single admin UI and gained an Events view",
   "openApiStatsModal() is now a read-only 'My API usage' sheet fed by /api/my-usage (+ today's cached/avwx/blocked counts) and /api/status maintenance state",
   "Admin preview (show hidden tools) verifies the password against /api/api-stats and keeps it only in a closure variable; never in DOM or storage",
   "Settings card label no longer depends on /api/status keys; Admin Console shortcut always visible"
  ],
  "stats": null
 },
 {
  "v": "5.7.21",
  "title": "Clearer Top Bar on iPhone",
  "date": "2026-12-02",
  "sha": "ecbe064",
  "prev": "82f06ad",
  "summary": "v5.7.21: content moved below the iPhone status-bar blur",
  "commits": 1,
  "items": [
   {
    "icon": "📱",
    "title": "Clearer Top Bar on iPhone",
    "desc": "In the home-screen app the search bar and clock now sit a little lower, out of the blurred area under the iPhone status bar."
   }
  ],
  "notes": [
   "--top-gap CSS variable (20px in standalone display mode / navigator.standalone, 0 in a browser tab) added to body and top banners",
   "Bottom home-indicator area unchanged"
  ],
  "stats": null
 },
 {
  "v": "5.7.20",
  "title": "Settings Sync Across Devices",
  "date": "2026-12-02",
  "sha": "82f06ad",
  "prev": "1274daf",
  "summary": "v5.7.20: settings sync across devices",
  "commits": 1,
  "items": [
   {
    "icon": "🔄",
    "title": "Settings Sync Across Devices",
    "desc": "Units and all other preferences now sync between your devices. Changes made offline are sent when you are back online, and coming back to the app picks up changes from your other devices."
   }
  ],
  "notes": [
   "core.js: SYNC_KEYS registry (str/json localStorage formats) + efb_pref_rwy_* prefix; syncPref() writes localStorage + IndexedDB and queues the change; Storage.set routes through the same queue",
   "Push queue persisted in localStorage efb_sync_pending, flushed 1.5 s after the last change as ONE POST {pin, items}; also flushed on online, on returning to the app and at startup before pulling",
   "Pull: startup restore, and on returning after 2+ min away a cheap GET _lastUpdated check, full GET only if newer than efb_sync_pulled_at; changed values trigger a toast and a single reload (deferred while typing or a modal is open)",
   "cloudRestoreAll now also writes localStorage for synced keys in their own format; device-local keys (cloud PIN, access code, history, caches, tile config, ...) never sync",
   "api/settings.js: POST accepts {pin, items} (max 50 keys, 100 KB each, 300 KB total); strict PIN_HOURLY_LIMIT now applies only to PINs with no data, PINs with data use PIN_SYNC_HOURLY_LIMIT (default 600/h/IP); full GET also returns lastUpdated"
  ],
  "stats": null
 },
 {
  "v": "5.7.19",
  "title": "Reliable Updates",
  "date": "2026-12-02",
  "sha": "1274daf",
  "prev": "f575ca6",
  "summary": "v5.7.19: reliable updates",
  "commits": 1,
  "items": [
   {
    "icon": "🛟",
    "title": "Reliable Updates",
    "desc": "The app now always loads the newest version when you are online, the update banner only appears when there really is a newer version, and Settings has a Force update button if a device ever gets stuck."
   }
  ],
  "notes": [
   "sw.js: navigations are network-first (4 s timeout, cache:'no-store', fallback to cached /index.html); the old cache-first navigation kept stale pages until a new worker activated",
   "App code/data files are referenced as /file.js?v=APP_VERSION and stay cache-first; cacheFirstStatic only reads STATIC_CACHE; APP_VER in sw.js builds the precache list",
   "Update banner: waiting worker is asked GET_VERSION and only shown if it differs from window.APP_VERSION; background no-store fetch of /index.html also detects a newer version; applyAppUpdate reloads on controllerchange or after 3 s",
   "Settings > Data & Storage: Force update (forceAppUpdate in core.js) unregisters workers and clears caches except map tiles, keeping settings"
  ],
  "stats": null
 },
 {
  "v": "5.7.18",
  "title": "Version History",
  "date": "2026-12-02",
  "sha": "f575ca6",
  "prev": "a1c4185",
  "summary": "v5.7.18: version history and smarter update popup",
  "commits": 1,
  "items": [
   {
    "icon": "🗂️",
    "title": "Version History",
    "desc": "Browse every release with what changed and how much — and the update popup now only shows what is new since the version on your device."
   }
  ],
  "notes": [
   "New public/releases.js (window.RELEASES) is the single source for the update popup and the Help > Version History view; WHATS_NEW.changes removed from core.js",
   "Update popup: releases newer than the stored efb_seen_version (max 5 releases, 8 full items, rest as one-line rows); first run shows only the latest; cmpVersion() does numeric semver compare",
   "Help > Version History: collapsible per-release cards, search, technical-notes toggle, GitHub compare links, lazy 'Show older releases'"
  ],
  "stats": null
 },
 {
  "v": "5.7.17",
  "title": "Clearer Hour Detail & More Units",
  "date": "2026-12-02",
  "sha": "a1c4185",
  "prev": "d4f4721",
  "summary": "v5.7.17: clearer hour-detail sheet and app-wide altitude/wind units",
  "commits": 1,
  "items": [
   {
    "icon": "📐",
    "title": "Clearer Hour Detail & More Units",
    "desc": "The hour detail sheet is reorganised: a SURFACE summary and a compact winds & temps aloft table with one row per level. Settings now also lets you choose altitude (ft/m) and wind speed (kt, km/h, m/s), applied across the 24H trend."
   }
  ],
  "notes": [
   "Chart-tap sheet: header 'LCL · Z · relative' (+date), SURFACE summary card (category model/OBS/TAF, wind + crosswind vs limits, vis, est. ceiling, clouds, temp/dew/spread, QNH trend, DA, rain, storm, freezing level), one-row-per-level winds aloft; shear tag only >= 3 kt/1000 ft",
   "Settings > Unit Preferences: new Altitude (ft/m) and Wind (kt/km/h/m/s); all five units applied across the 24H trend (chart, strips, winds aloft, sheet); 'Units' shortcut in the trend header",
   "Tests for conversions, pills and the sheet in non-default units"
  ],
  "stats": {
   "files": 7,
   "added": 395,
   "removed": 164
  }
 },
 {
  "v": "5.7.16",
  "title": "One-Tap Updates & Go/No-Go in Tools",
  "date": "2026-12-02",
  "sha": "d4f4721",
  "prev": "7c2625e",
  "summary": "v5.7.16: one-tap updates, Go/No-Go moved to Tools, cockpit timer removed",
  "commits": 1,
  "items": [
   {
    "icon": "🔄",
    "title": "One-Tap Updates & Go/No-Go in Tools",
    "desc": "Tapping \"Update available\" now reloads once the new version is ready, with no more repeated taps. Go / No-Go moved to the Tools tab, with a one-line summary label in the TAF view (tap it to open the full timeline). The cockpit timer was removed."
   }
  ],
  "notes": [
   "Update banner reloaded after a fixed 1.5 s, often before the new service worker took control (iOS), landing on the old version; now reloads on controllerchange (10 s safety net) and handles taps while the update is still downloading. Verified with a real SW update test.",
   "Go/No-Go timeline lives in Tools under Personal Minimums; TAF areas show a one-line, colored summary label that opens it",
   "Cockpit Timer / Fuel countdown and its code removed (fuel-burn tool kept)"
  ],
  "stats": {
   "files": 9,
   "added": 94,
   "removed": 122
  }
 },
 {
  "v": "5.7.15",
  "title": "Rain, Storms, Icing & Pressure in the Trend",
  "date": "2026-12-02",
  "sha": "7c2625e",
  "prev": "2d94186",
  "summary": "v5.7.15: rain/storm, freezing level, QNH/density altitude and past 6 h observations in the 24H trend",
  "commits": 1,
  "items": [
   {
    "icon": "⛈️",
    "title": "Rain, Storms, Icing & Pressure in the Trend",
    "desc": "The trend now covers the past 6 hours with real METAR observations (flight category row, plus observed temperature and dew point on the chart) and the next 24 hours. New strips show rain chance and storm risk, freezing level, and QNH with density altitude."
   }
  ],
  "notes": [
   "Window now 6 h past + 24 h ahead (30 h); every 'now' lookup switched from hour-of-day matching to absolute time (meteoIndexAt)",
   "New rows: rain % with storm risk (CAPE/lifted index), freezing level vs airport elevation, QNH with 3-h trend and density altitude",
   "OBS row + temp/dew dots from real METARs via new /api/obs-history (aviationweather.gov, Redis 10 min, no AVWX quota, gated like map-config)",
   "QNH trend arrows only on labelled cells (others in tap detail)",
   "Tests: obs-history endpoint (400/403/502, mapping, cache), index lookup with repeated hour-of-day, storm/freezing/DA helpers, 30-cell rows"
  ],
  "stats": {
   "files": 10,
   "added": 485,
   "removed": 67
  }
 },
 {
  "v": "5.7.14",
  "title": "Smarter 24H Trend",
  "date": "2026-12-02",
  "sha": "2d94186",
  "prev": "ccb0cde",
  "summary": "v5.7.14: 24H trend strips - model category vs TAF, wind vs minimums, cloud layers",
  "commits": 1,
  "items": [
   {
    "icon": "🛩️",
    "title": "Smarter 24H Trend",
    "desc": "The 24H trend now shows hour-by-hour strips under the chart: model flight category versus the TAF, wind against your personal minimums and runway, and low/mid/high cloud cover. Tap any hour for details. Model estimates only."
   }
  ],
  "notes": [
   "Open-Meteo low/mid/high cloud cover added; hour-aligned strips under the meteogram (TAF tab and 24H TREND pane)",
   "Model flight category (visibility + estimated cloud base from T-Td) with a TAF row and a 'model worse than TAF' flag",
   "Model vs current METAR check: 2+ categories apart dims the model row and warns (real case: RCTP 17Z model LIFR fog vs METAR 7000 FEW015 MVFR)",
   "Wind row vs personal minimums and selected runway; model gusts count only when >= 10 kt above the mean (METAR rule), else every hour tripped",
   "Tap an hour for details; tests for categories, ceiling, TAF row, wind, gust rule and the METAR check"
  ],
  "stats": {
   "files": 8,
   "added": 316,
   "removed": 10
  }
 },
 {
  "v": "5.7.13",
  "title": "24H Trend Gets Its Own Tab",
  "date": "2026-12-02",
  "sha": "ccb0cde",
  "prev": "03e797d",
  "summary": "v5.7.13: 24H TREND pane replaces D-ATIS; fix meteogram window and axis",
  "commits": 1,
  "items": [
   {
    "icon": "📈",
    "title": "24H Trend Gets Its Own Tab",
    "desc": "In the Weather tab, D-ATIS is replaced by 24H TREND (meteogram and winds aloft). The trend now always shows the next 24 hours instead of the local calendar day, and the time axis shows correct Zulu times."
   }
  ],
  "notes": [
   "Weather tab pills: METAR | TAF | 24H TREND; meteogram + winds aloft moved out of the TAF pane into the new pane; D-ATIS pane and loader removed (it fetched /api/atis on every airport load: 1-2 calls/open)",
   "Meteogram showed the local calendar day (forecast_days=1); now a rolling window from 1 h ago to +22 h (past_hours=1&forecast_hours=23)",
   "Axis labels printed the array index as 'Nz' although Open-Meteo returns local time; now converted to Zulu with the station UTC offset",
   "Smoke test for Zulu labels (incl. +5:30) and the new pills"
  ],
  "stats": {
   "files": 8,
   "added": 104,
   "removed": 327
  }
 },
 {
  "v": "5.7.12",
  "title": "Go / No-Go Shows Current Weather",
  "date": "2026-12-02",
  "sha": "03e797d",
  "prev": "f525731",
  "summary": "v5.7.12: current METAR in Go/No-Go, dashboard airport count, fresh dashboard TAFs",
  "commits": 1,
  "items": [
   {
    "icon": "🧭",
    "title": "Go / No-Go Shows Current Weather",
    "desc": "The Go / No-Go card now starts with a NOW row: the current METAR with the elements that break your minimums highlighted in red, plus a NOW cell in the hourly strip. The dashboard shows how many airports you track, and its forecasts now refresh after 30 minutes."
   }
  ],
  "notes": [
   "Fix (safety): dashboard reused saved TAFs of any age; now always goes through secureFetch (30-min freshness) and shows the TAF issue time",
   "Go/No-Go: NOW (METAR) row with violating tokens highlighted, NOW cell in the strip; when departing within the hour a NO-GO METAR overrides a GO forecast in the window summary",
   "currentMetarCond() shared by checkMins and the timeline",
   "Dashboard shows total airport count",
   "Tests: highlight + escaping, stale-TAF refetch, departing-now rule (mutation-checked)"
  ],
  "stats": {
   "files": 8,
   "added": 215,
   "removed": 54
  }
 },
 {
  "v": "5.7.11",
  "title": "Accurate Usage Counts",
  "date": "2026-12-02",
  "sha": "f525731",
  "prev": "9750d03",
  "summary": "v5.7.11: accurate usage counters and per-user hourly limits",
  "commits": 1,
  "items": [
   {
    "icon": "📊",
    "title": "Accurate Usage Counts",
    "desc": "Admin usage now counts only data actually served (cache vs AVWX), shows blocked requests separately, and each person can get their own hourly limit."
   }
  ],
  "notes": [
   "Usage counted only for served requests, split into cache hits and AVWX calls; 429s counted separately as blocked (were all counted as calls)",
   "Counters awaited before responding so Vercel can't drop them",
   "Per-user hourly_limit (10-100000, blank = default) set in admin panel; valid access codes no longer share the per-IP backstop",
   "Admin list shows served/cache/AVWX/blocked/this-hour; stats panel shows users' AVWX total for reconciliation; names escaped",
   "Tests for counters, limits, IP backstop, admin validation"
  ],
  "stats": {
   "files": 13,
   "added": 273,
   "removed": 61
  }
 },
 {
  "v": "5.7.10",
  "title": "Dashboard & Weather Share Data",
  "date": "2026-12-02",
  "sha": "9750d03",
  "prev": "2630e83",
  "summary": "v5.7.10: cut API usage further; share data between dashboard and weather page",
  "commits": 1,
  "items": [
   {
    "icon": "♻️",
    "title": "Dashboard & Weather Share Data",
    "desc": "Opening an airport from the dashboard reuses the weather it already downloaded (METAR 10 min, TAF 30 min). Coming back to the app refreshes gently instead of re-downloading everything, and duplicate requests are merged."
   }
  ],
  "notes": [
   "One reopen handler (was two): after >= 15 min away, refresh using the on-device cache; no more wiping every cache after an hour",
   "Force refresh clears only the current airport's METAR/TAF/ATIS",
   "On-device freshness: METAR 10 min, TAF 30 min, station 7 d, near/search 1 d",
   "secureFetch merges concurrent identical requests (open: 15 -> 10 calls for 3 airports; reopen: 6 -> 4)",
   "Server: shared-cache hits are served before the hourly limit and do not use anyone's budget (test + mutation-checked)",
   "CI: Playwright 1.63.0 so WebKit installs on current Ubuntu"
  ],
  "stats": {
   "files": 10,
   "added": 74,
   "removed": 61
  }
 },
 {
  "v": "5.7.9",
  "title": "No More Background Data Use",
  "date": "2026-12-02",
  "sha": "2630e83",
  "prev": "f025bd1",
  "summary": "v5.7.9: stop background polling that drained the hourly API budget",
  "commits": 2,
  "items": [
   {
    "icon": "🔋",
    "title": "No More Background Data Use",
    "desc": "The app no longer refreshes on a timer. Weather updates when you open the app, come back to it after 15+ minutes, or tap refresh. Airport info is remembered for 7 days, and if the hourly limit is reached you see your saved data instead of errors."
   }
  ],
  "notes": [
   "Remove the 10-min main reload and all dashboard refresh timers (two 20-min dashboard loops could run at once). Refresh only on open, on return to the app after >= 15 min away, or manual refresh.",
   "Station info cached on-device for 7 days (was re-fetched every refresh)",
   "429: no automatic retries (each retry counted against the limit); show saved data with a notice instead",
   "Usage chip polls every 60 s and only while visible",
   "Smoke test fires every periodic timer and asserts zero weather calls (old build: 21 calls per cycle for 3 airports)"
  ],
  "stats": {
   "files": 9,
   "added": 116,
   "removed": 53
  }
 },
 {
  "v": "5.7.8",
  "title": "Go / No-Go Timeline",
  "date": "2026-12-02",
  "sha": "f025bd1",
  "prev": "2a90498",
  "summary": "v5.7.8: Go / No-Go timeline against personal minimums",
  "commits": 1,
  "items": [
   {
    "icon": "🚦",
    "title": "Go / No-Go Timeline",
    "desc": "A new card under the TAF bar checks every forecast hour against your personal minimums and shows GO, MARGINAL (only a TEMPO/PROB group fails) or NO-GO. Pick your departure time and flight length to see the verdict for your planned window."
   }
  ],
  "notes": [
   "evaluateAgainstMins(): shared limit check, used by checkMins (same violation strings) and the timeline",
   "buildGoNoGoTimeline(): hour-by-hour TAF evaluation; base FROM/BECMG state with field inheritance, TEMPO/INTER/PROB as MARGINAL; VRB treated as full crosswind in forecasts",
   "Timeline card below the TAF: departure time, duration, colored hourly strip, tap for reasons, planning-aid disclaimer",
   "Smoke tests for GO/MARGINAL/NOGO/NODATA, inheritance, BECMG, PROB"
  ],
  "stats": {
   "files": 8,
   "added": 354,
   "removed": 26
  }
 },
 {
  "v": "5.7.7",
  "title": "Faster, More Reliable Loading",
  "date": "2026-12-02",
  "sha": "2a90498",
  "prev": "75e33cb",
  "summary": "v5.7.7: shared weather cache and request timeouts",
  "commits": 1,
  "items": [
   {
    "icon": "⚡",
    "title": "Faster, More Reliable Loading",
    "desc": "Weather is now shared between users for a short time (METAR 2 min, TAF 5 min), so loads are faster and use less of the data quota. Requests that hang now time out after 12 seconds and fall back to your last saved data instead of spinning forever."
   }
  ],
  "notes": [
   "weather: cache AVWX responses in Redis (METAR 2 min, TAF 5 min, station 7 d, search/near 1 d); access checks and rate limits still run on every request; X-Wx-Cache HIT/MISS header",
   "Client: fetchWithTimeout (12 s main data, 10 s open-meteo) so a hung request falls back to cached data instead of spinning",
   "Test: second request within the window skips AVWX"
  ],
  "stats": {
   "files": 9,
   "added": 74,
   "removed": 12
  }
 },
 {
  "v": "5.7.6",
  "title": "Taiwan Virtual ATC Link Fixed",
  "date": "2026-12-02",
  "sha": "75e33cb",
  "prev": "c205630",
  "summary": "v5.7.6: fix blank in-app page for Taiwan Virtual ATC",
  "commits": 2,
  "items": [
   {
    "icon": "🇹🇼",
    "title": "Taiwan Virtual ATC Link Fixed",
    "desc": "The Taiwan Virtual ATC button now opens the site in your browser instead of a blank in-app page. Other sites that refuse in-app viewing now show an “Open in Browser” screen again."
   }
  ],
  "notes": [
   "tests/check-syntax.mjs: node --check on all JS, JSON validation",
   "tests/api.test.mjs: 13 handler tests against an in-memory Upstash stand-in (auth fail-closed, lockouts, input validation, check-frame redirects, awos-live, map-config, settings limits)",
   "tests/smoke.test.cjs: loads the app in Chromium with the API faked; fails on any JS error or missing file",
   "GitHub Actions workflow runs all three; .gitignore for node_modules"
  ],
  "stats": {
   "files": 13,
   "added": 462,
   "removed": 24
  }
 },
 {
  "v": "5.7.5",
  "title": "Live AWOS for More Airports",
  "date": "2026-12-02",
  "sha": "c205630",
  "prev": "47b1858",
  "summary": "v5.7.5: Live AWOS button for any US airport with an awos.live page",
  "commits": 2,
  "items": [
   {
    "icon": "📡",
    "title": "Live AWOS for More Airports",
    "desc": "The Live Sensor button now appears for any US airport that has an awos.live page (not just KMHR). If an airport has none, the button stays hidden."
   }
  ],
  "notes": [
   "New /api/awos-live checks whether https://<icao>.awos.live exists (US ICAO only; Redis 7 d yes / 3 d no; CDN cached)",
   "Live Sensor buttons, modal title and Open Site follow the loaded airport; hidden when no AWOS Live page exists (was KMHR-only)",
   "Briefing 'Live AWOS' link shown only for airports known to have one airport's Live Sensor button visible."
  ],
  "stats": {
   "files": 10,
   "added": 156,
   "removed": 18
  }
 },
 {
  "v": "5.7.4",
  "title": "New Map Tiles & Link-Outs",
  "date": "2026-12-02",
  "sha": "47b1858",
  "prev": "1ab52e9",
  "summary": "v5.7.4: map tiles via env-var CARTO key, all airports on map, NOTAM/SIGMET as links",
  "commits": 1,
  "items": [
   {
    "icon": "🗺️",
    "title": "New Map Tiles",
    "desc": "The dashboard map and the great-circle map now use CARTO dark tiles (with an API key). Airports that aren’t in the built-in database now also get a map pin — their coordinates are looked up once and remembered."
   },
   {
    "icon": "🔗",
    "title": "NOTAM & SIGMET Link-Outs",
    "desc": "The upstream NOTAM and SIGMET feeds are no longer reliable, so the in-app lists were replaced by quick buttons to the FAA NOTAM Search, AWC SIGMET/AIRMET, AWC Graphical Forecasts, and (for non-US airports) your local weather authority."
   }
  ],
  "notes": [
   "Map tiles: CARTO dark tiles with key from Vercel env CARTO_TILE_KEY, served by new /api/map-config (never in the public repo); keyless Esri dark tiles as fallback; dedicated long-lived SW tile cache (3000 cap)",
   "Dashboard map: coordinate fallback (cache, current station, one-time station lookup) so airports missing from airport-db.js get pins",
   "Remove in-app NOTAM and SIGMET/AIRMET (upstreams dead); replace with FAA NOTAM, AWC SIGMET, AWC GFA and local-authority link buttons",
   "Delete api/notam.js and api/sigmet.js"
  ],
  "stats": {
   "files": 13,
   "added": 318,
   "removed": 651
  }
 },
 {
  "v": "5.7.3",
  "title": "Audit Fixes",
  "date": "2026-12-02",
  "sha": "1ab52e9",
  "prev": "20c9e6a",
  "summary": "v5.7.3: fix NOTAM route, stale ATIS caching, METAR/NOTAM escaping",
  "commits": 5,
  "items": [
   {
    "icon": "🛠️",
    "title": "Audit Fixes",
    "desc": "NOTAM route fixed, ATIS no longer served stale from the offline cache, METAR/NOTAM text escaped, icons and images self-hosted, admin and maintenance checks hardened."
   }
  ],
  "notes": [
   "Move notam.js into api/ (prod /api/notam returned 404)",
   "Move airspace-chart.jpg into public/ (prod returned 404)",
   "Service worker: all non-weather /api/ paths network-only (ATIS was served cache-first indefinitely); drop dead precache entries",
   "Escape raw METAR/NOTAM text before highlighting; escape print view",
   "Remove weaker duplicate escHtml; reject non-http(s) resource URLs",
   "Correct magnetic variation hint text (math unchanged)",
   "weather: validate type/station before building AVWX URL; 503 instead of cold-start throw when no keys; no key fallback on upstream 4xx; TTL on 429 exhaustion marker; no internal error details to client",
   "check-frame: redirect manual, block link-local/CGNAT/IPv6/numeric hosts",
   "Remove unused stream and awos proxies",
   "Resized icons (192/512/maskable/180) in public/; manifest declares real sizes",
   "Splash plane image served from public/ (root copies 404'd in prod)",
   "Remove duplicate 8.6 MB appicon.png, unused plane images, dead gc-tools-extension patch, and the Jeppesen PDF",
   "package.json versions and README synced to v5.7.3",
   "Flag missing magnetic variation instead of silently using 0"
  ],
  "stats": {
   "files": 33,
   "added": 564,
   "removed": 649
  }
 },
 {
  "v": "5.7.1",
  "title": "Stability Fixes",
  "date": "2026-12-01",
  "sha": "20c9e6a",
  "prev": "1ad57aa",
  "summary": "Restored v5.7.1 after the v5.7.2 rollback",
  "commits": 1,
  "items": [
   {
    "icon": "🩹",
    "title": "Stability Fixes",
    "desc": "Fixed the in-app viewer (and update button) freezing after the app had been open a while. A new version deploying in the background no longer wipes the running app’s cache; the in-app viewer now times out its embed check instead of hanging; and reloads can no longer stall on a slow network."
   }
  ],
  "notes": [],
  "status": "restored",
  "stats": {
   "files": 14,
   "added": 601,
   "removed": 939
  }
 },
 {
  "v": "5.7.2",
  "title": "Rolled Back",
  "date": "2026-12-01",
  "sha": "1ad57aa",
  "prev": "9f3a4d7",
  "summary": "Release METAR GO v5.7.2: weather integrity, shared cache and API diagnostics",
  "commits": 1,
  "items": [
   {
    "icon": "↩️",
    "title": "Rolled Back",
    "desc": "This release caused server errors in production and was rolled back to v5.7.1 the same day."
   }
  ],
  "notes": [],
  "status": "rolled-back",
  "stats": {
   "files": 14,
   "added": 939,
   "removed": 601
  }
 },
 {
  "v": "5.7.1",
  "title": "Stability Fixes",
  "date": "2026-10-22",
  "sha": "9f3a4d7",
  "prev": "2f3fdc5",
  "summary": "eliminate in-app viewer + update-tap freezes after long uptime (v5.7.1) (#13)",
  "commits": 7,
  "items": [
   {
    "icon": "🩹",
    "title": "Stability Fixes",
    "desc": "Fixed the in-app viewer (and update button) freezing after the app had been open a while. A new version deploying in the background no longer wipes the running app’s cache; the in-app viewer now times out its embed check instead of hanging; and reloads can no longer stall on a slow network."
   }
  ],
  "notes": [
   "sw.js: drop skipWaiting() from install — a new worker now waits for the user to tap the update banner (which posts SKIP_WAITING) instead of wiping the live session's cache.",
   "sw.js: cacheFirstStatic now uses fetchWithTimeout (12s) with the existing navigate→index.html fallback, so a slow network can't freeze a reload/asset.",
   "sw.js: route /api/check-frame and /api/sigmet as API (network-first + timed) instead of cache-first-forever with no timeout.",
   "app.js: openInAppBrowser aborts the /api/check-frame probe after 4s and loads the iframe optimistically on timeout/error; plus a 6s loader safety-hide.",
   "index.html: applyAppUpdate is now double-tap-guarded and always force-reloads ~1.5s after tap, so a slow/missed controllerchange can't leave it on \"Updating…\". Co-authored-by: Claude <noreply@anthropic.com>"
  ],
  "stats": {
   "files": 5,
   "added": 75,
   "removed": 50
  }
 },
 {
  "v": "5.7.0",
  "title": "Pre-Flight Briefing",
  "date": "2026-07-24",
  "sha": "2f3fdc5",
  "prev": "601c52e",
  "summary": "Pre-Flight Briefing box with instructor's weather links (v5.7.0) (#12)",
  "commits": 1,
  "items": [
   {
    "icon": "📋",
    "title": "Pre-Flight Briefing",
    "desc": "A new Pre-Flight Briefing box on the Tools page collects your instructor’s recommended weather sites — official briefing (1800wxbrief, GFA, METAR/TAF), winds & temps aloft, satellite (GOES, Zoom Earth), Windy, and FAA cameras. They open in the in-app viewer, and where the site supports it, follow the airport you’re viewing."
   }
  ],
  "notes": [
   "New \"📋 Pre-Flight Briefing\" box on the Tools page (sibling to Aviation Tools Collection + My Resources) → opens a resources-style view via openToolsExtension('briefing').",
   "BRIEFING_LINKS: 10 sources in 4 categories (Official Briefing, Winds & Temps, Satellite & Radar, Cameras & Local). Each opens via openInAppBrowser (frame- checks + embeds or falls back), with a \"US only\" region badge on US-specific sources and a host preview.",
   "Smart per-airport targeting (_briefingCtx): AWC METAR/TAF by ICAO; Windy, Zoom Earth, FAA cams by lat/lon — resolved from the loaded station, then the default airport, then KMHR. A \"Targeting: {ICAO}\" chip shows the active airport.",
   "Extension view logic extended to a third view ('briefing'); showToolsMenu and openTool updated to include the briefing panel. Co-authored-by: Claude <noreply@anthropic.com>"
  ],
  "stats": {
   "files": 4,
   "added": 156,
   "removed": 15
  }
 },
 {
  "v": "5.6.3",
  "title": "My Resources Box",
  "date": "2026-07-24",
  "sha": "601c52e",
  "prev": "3f05e1a",
  "summary": "My Resources as its own box on the Tools page (v5.6.3) (#11)",
  "commits": 1,
  "items": [
   {
    "icon": "📌",
    "title": "My Resources Box",
    "desc": "Your saved links, PDFs, and notes now have their own box on the Tools page, right beside the Aviation Tools Collection — tap it to open your resources directly."
   }
  ],
  "notes": [
   "Add a \"📌 My Resources\" info-card on the Tools page next to the Aviation Tools Collection, wired to openToolsExtension('resources').",
   "openToolsExtension(view) records which view to show; showToolsMenu now displays either the tool grid OR My Resources (not both), titling the header accordingly. Removed the in-overlay resources heading. Co-authored-by: Claude <noreply@anthropic.com>"
  ],
  "stats": {
   "files": 4,
   "added": 39,
   "removed": 27
  }
 },
 {
  "v": "5.6.2",
  "title": "Tap-to-Update",
  "date": "2026-07-24",
  "sha": "3f05e1a",
  "prev": "3d95362",
  "summary": "in-app \"tap to refresh\" banner when a new version is available (v5.6.2) (#10)",
  "commits": 1,
  "items": [
   {
    "icon": "🔄",
    "title": "Tap-to-Update",
    "desc": "When a newer version is available, a blue “Update available — tap to refresh” bar now appears at the top. Tap it to reload straight into the latest version — no more closing and reopening to force an update."
   }
  ],
  "notes": [
   "New #update-banner (blue, top, tappable) shown when a fresh worker reaches the \"installed\" state while a controller already exists (i.e. a real update, not first install).",
   "SW registration now checks for updates on load, on regaining focus, and hourly (registration.update()); wires updatefound/statechange; and reloads once on controllerchange — but only after the user taps (guarded so we never auto-reload on first install or a background activation).",
   "applyAppUpdate() posts SKIP_WAITING to any waiting worker (new sw.js message handler) then reloads; falls back to a direct reload when the new worker is already active. Note: the banner starts appearing on the *next* deploy after this one, since this version seeds the detection code. Co-authored-by: Claude <noreply@anthropic.com>"
  ],
  "stats": {
   "files": 3,
   "added": 100,
   "removed": 6
  }
 },
 {
  "v": "5.6.1",
  "title": "My Resources Under the Tools",
  "date": "2026-07-24",
  "sha": "3d95362",
  "prev": "39060a4",
  "summary": "surface My Resources below the tool grid + open FAA cams in-app (v5.6.1) (#9)",
  "commits": 1,
  "items": [],
  "notes": [
   "My Resources is pulled out of its separate sub-tab and now renders as a section directly below the Aviation Tools collection in one scrolling view. Removed the Tools/Resources tab bar and the switchToolsTab toggle; showToolsMenu now shows both the tool grid and My Resources (and loads it), openTool hides both when a specific tool opens.",
   "FAA Weather Cams (map WEBCAMS mode) now opens in the in-app browser via openInAppBrowser() — the same viewer My Resources uses, which frame-checks and embeds the site (falling back to open-external only if blocked) — instead of forcing a new tab. Co-authored-by: Claude <noreply@anthropic.com>"
  ],
  "stats": {
   "files": 5,
   "added": 33,
   "removed": 44
  }
 },
 {
  "v": "5.6.0",
  "title": "FAA Weather Cams & Live AWOS",
  "date": "2026-07-24",
  "sha": "39060a4",
  "prev": "1f79c5d",
  "summary": "FAA Weather Cams map mode, fix KMHR AWOS source, add region badges (v5.6.0) (#8)",
  "commits": 1,
  "items": [
   {
    "icon": "📷",
    "title": "FAA Weather Cams",
    "desc": "The Map tab has a 📷 WEBCAMS mode that opens the FAA Weather Camera network (live imagery across the US & Alaska) in the in-app viewer."
   },
   {
    "icon": "📡",
    "title": "KMHR Live AWOS Fixed",
    "desc": "The old KMHR sensor site went offline. The Live Sensor button now opens kmhr.awos.live instead."
   },
   {
    "icon": "🇺🇸",
    "title": "Region Labels",
    "desc": "Features whose data source only covers a specific region — like SIGMET/AIRMET and the FAA Weather Cams — now carry a clear “US only” badge so it’s obvious at a glance."
   }
  ],
  "notes": [
   "Map: new \"📷 WEBCAMS\" mode opens the FAA Weather Camera network (weathercams.faa.gov) in a new tab. The FAA site blocks embedding, so the mode shows a panel with a prominent open-external button (setMapMode now toggles the iframe vs. the panel; initWindyMap skips loading in cams mode).",
   "AWOS: the old KMHR sensor (http://kmhr.awosnet.com) is offline. The Live Sensor modal now loads https://kmhr.awos.live/home directly in the iframe (https, no proxy/mixed-content), with the header \"OPEN SITE ↗\" as the guaranteed fallback if the site refuses framing. Legacy /api/awos scrape proxy repointed off the dead domain.",
   "Region labels: new reusable .region-badge pill (\"US only\") on both SIGMET/AIRMET headers and the FAA cams panel, so region-limited features are obvious at a glance. Co-authored-by: Claude <noreply@anthropic.com>"
  ],
  "stats": {
   "files": 6,
   "added": 117,
   "removed": 22
  }
 },
 {
  "v": "5.5.3",
  "title": "SIGMET / AIRMET Fix",
  "date": "2026-07-24",
  "sha": "1f79c5d",
  "prev": "4b48640",
  "summary": "proxy SIGMET/AIRMET server-side + fix silent-error state (v5.5.3) (#7)",
  "commits": 1,
  "items": [],
  "notes": [
   "New api/sigmet.js serverless proxy (mirrors the NOTAM proxy): server-side fetch to aviationweather.gov airsigmet, validates bbox, normalizes to an array, real HTTP status on failure. No API key. Wired via vercel.json.",
   "fetchSigairmet now calls /api/sigmet instead of aviationweather.gov, so the browser no longer hits AWC directly.",
   "Distinguish a failed fetch from a genuinely-empty result: a rejected fetch now renders a clear \"⚠️ Couldn't load SIGMET/AIRMET\" state (new renderSigairmetError helper, reused by refreshSigairmet) instead of the misleading \"No active SIGMETs\". Coverage stays US-airspace only (AWC airsigmet); non-US airports keep the national-authority link as before. Co-authored-by: Claude <noreply@anthropic.com>"
  ],
  "stats": {
   "files": 5,
   "added": 83,
   "removed": 12
  }
 },
 {
  "v": "5.5.2",
  "title": "Accurate Country Grouping",
  "date": "2026-07-22",
  "sha": "4b48640",
  "prev": "f345582",
  "summary": "group dashboard airports by real station country, not just local DB (v5.5.2) (#6)",
  "commits": 1,
  "items": [
   {
    "icon": "🌍",
    "title": "Accurate Country Grouping",
    "desc": "Group By: Country / Continent now uses each airport’s real country from its live station data, so airports outside the bundled database no longer fall into “Other”. Newly added airports drop into the right group as soon as their data loads."
   }
  ],
  "notes": [
   "Store the station's ISO country (stationCountry) in the dashboard cache, in both the live fetch and the local-cache hydration paths.",
   "New _dashAirportCountry(icao) resolves country from fetched station data first, falling back to the local DB — used by both the country and continent grouping branches.",
   "After a refresh, if a newly-fetched airport's country changes the bucketing (e.g. a just-added out-of-DB airport), re-render once so it lands in the correct group. A signature guard keeps steady-state refreshes from re-rendering and collapsing open forecast panes. Co-authored-by: Claude <noreply@anthropic.com>"
  ],
  "stats": {
   "files": 4,
   "added": 49,
   "removed": 9
  }
 },
 {
  "v": "5.5.1",
  "title": "Forecast on Every Card & CLOCK Tab",
  "date": "2026-07-22",
  "sha": "f345582",
  "prev": "0248bd2",
  "summary": "forecast toggle on raw cards + rename WORLD tab to CLOCK (v5.5.1) (#5)",
  "commits": 1,
  "items": [
   {
    "icon": "📋",
    "title": "Forecast on Every Card",
    "desc": "The 📋 Show forecast toggle (which replaced the old radar toggle) now appears on every card in both Raw and Detailed views. Tap it to expand that airport’s TAF inline — colour-coded by flight rules — without leaving the dashboard."
   },
   {
    "icon": "🕐",
    "title": "CLOCK Tab",
    "desc": "The WORLD tab is now labelled CLOCK — the same world-clock feature, with a clearer name."
   }
  ],
  "notes": [
   "The 📋 Show forecast toggle now also renders on Raw-view dashboard cards (previously Detailed-only), so the inline TAF is available in both card styles. toggleCardTaf is view-agnostic; the raw card just needed the same dash-taf-* block.",
   "Rename the WORLD tab label to CLOCK (and the matching Help section title). The internal tab id stays 'world' so no routing changes. Co-authored-by: Claude <noreply@anthropic.com>"
  ],
  "stats": {
   "files": 4,
   "added": 23,
   "removed": 9
  }
 },
 {
  "v": "5.5.0",
  "title": "Instant Dashboard Load",
  "date": "2026-07-22",
  "sha": "0248bd2",
  "prev": "64468bd",
  "summary": "instant dashboard load, per-card TAF, smarter map view (v5.5.0) (#4)",
  "commits": 1,
  "items": [
   {
    "icon": "⚡",
    "title": "Instant Dashboard Load",
    "desc": "Tracked airports now paint instantly from your last-known local cache when the dashboard opens, instead of every card sitting on Loading… while it fetches. Fresh data still refreshes quietly in the background."
   },
   {
    "icon": "🗺️",
    "title": "Smarter Map Open",
    "desc": "The dashboard Map view now opens centered on your Default Airport at a readable zoom instead of the whole zoomed-out globe. A new 📍 button recenters on your current GPS location on demand."
   },
   {
    "icon": "🌊",
    "title": "Cleaner Map Edges",
    "desc": "Pinching or zooming the dashboard map out no longer reveals a gray void around the world — the map now stays locked to a single world copy on a dark backdrop."
   }
  ],
  "notes": [
   "Faster load: hydrate the in-memory card cache synchronously from the localStorage secureFetch cache on open (stale-while-revalidate), so tracked airports paint instantly from last-known data instead of every card sitting on \"Loading…\" until the concurrency-2 fetch pool reaches it. Fresh data still refreshes quietly in the background.",
   "Replace the per-card radar toggle with an inline TAF forecast toggle (\"Show forecast\"): expands the colour-coded terminal forecast right in the card — a more useful glance than the radar mini-map. Loads lazily from the local TAF cache, falling back to a fetch. Removes the now-dead RainViewer radar helpers. New classes are namespaced dash-taf-* to avoid colliding with the existing meteogram .taf-block.",
   "Dashboard map now opens centered on the user's Default Airport (or a single tracked airport, else all pins) at a readable zoom instead of the zoomed-out whole globe. Adds a 📍 control to recenter on the phone's GPS on demand. Background refreshes no longer yank the view around.",
   "Lock the map to a single world copy (maxBounds + minZoom) and force a dark container background that out-specifies Leaflet's default, so pinching/zooming out no longer reveals the grey/white void beyond the map edges. Co-authored-by: Claude <noreply@anthropic.com>"
  ],
  "stats": {
   "files": 5,
   "added": 235,
   "removed": 176
  }
 },
 {
  "v": "5.4.3",
  "title": "Update Notes",
  "date": "2026-07-04",
  "sha": "64468bd",
  "prev": "00b1945",
  "summary": "bump to v5.4.3 + add What's New entry",
  "commits": 1,
  "items": [],
  "notes": [],
  "stats": {
   "files": 3,
   "added": 10,
   "removed": 5
  }
 },
 {
  "v": "5.4.1",
  "title": "Tidier Settings on iPhone",
  "date": "2026-07-04",
  "sha": "00b1945",
  "prev": "5be7e5b",
  "summary": "stack Settings Group By row vertically on phone screens (v5.4.1)",
  "commits": 3,
  "items": [],
  "notes": [
   "index.html: change atisSource from <span> to <a target=\"_blank\"> with href=\"https://atis.info\" as the safe initial value.",
   "renderAtis success path: set srcEl.href to the correct API URL (atis.info/api/<ICAO> or datis.clowd.io/api/<ICAO>) so the link navigates to the actual data page.",
   "renderAtis error path: set href to atis.guru/atis/<ICAO> and drop the misleading \"(open ↗)\" text from the source label (the label itself is now the link).",
   "openAtisPopup: fix 'info' case URL — was missing /api/ prefix, opening a non-existent page on atis.info.",
   "loadAtisFor: add force parameter so the retry button can bypass the dedup guard via loadAtisFor(icao, true) instead of the broken inline _atisLoadedFor=null that couldn't reach the module-scope let. 4xx/5xx response). Icecast/Shoutcast streams that accept the TCP connection but never deliver audio frames (a silently-offline feed) hang indefinitely in the browser buffering spinner with no error event. Fix: after injecting the stream HTML, attach event listeners to each <audio> element that start a 15-second timer on 'waiting'/'stalled'. If 'playing'/'canplay' fires within the window the timer is cleared — the stream is working and we don't interfere. If the stream never plays within 15 s it's shown as offline and the \"Try LiveATC ↗\" fallback button appears so the user can try an alternative source. The hasPlayed flag prevents a brief mid-stream buffer underrun from later triggering the offline state after the stream has already played."
  ],
  "stats": {
   "files": 5,
   "added": 95,
   "removed": 24
  }
 },
 {
  "v": "5.4.0",
  "title": "Opens on Your Dashboard",
  "date": "2026-06-26",
  "sha": "5be7e5b",
  "prev": "8f1c617",
  "summary": "land on dashboard on reopen + per-user API usage chip (v5.4.0)",
  "commits": 1,
  "items": [],
  "notes": [],
  "stats": {
   "files": 7,
   "added": 211,
   "removed": 10
  }
 },
 {
  "v": "5.3.0",
  "title": "US D-ATIS from atis.info",
  "date": "2026-06-26",
  "sha": "8f1c617",
  "prev": "4c11a2e",
  "summary": "add atis.info as primary US D-ATIS source (v5.3.0)",
  "commits": 1,
  "items": [],
  "notes": [
   "New tryAtisInfo() called before tryClowdIo(). Identical expected shape: [{airport, type:\"arr|dep|combined\", code, datis}] — atis.info is a continuation of the same project so the schema should match.",
   "If atis.info returns non-JSON or an unrecognised shape, the first 240 chars are logged to Vercel so we can adjust the parser without shipping another release.",
   "Aggregated _diag in the unavailable card shows what every source returned so we can debug from the client when both fail. Frontend:",
   "openAtisPopup() now routes by source: 'info' → atis.info/<ICAO>, 'clowd' → datis.clowd.io/api/<ICAO>, default → atis.guru.",
   "The in-header 'Open ↗' button no longer has a hardcoded source — renderAtis() attaches the right onclick handler based on what source actually supplied the data.",
   "Credibility footer updated: 'US airports use atis.info (FAA D-ATIS aggregator) with datis.clowd.io as fallback.' If the actual atis.info response shape differs from clowd.io, the parser falls through to clowd.io transparently and the Vercel logs will show the snippet so the parser can be tweaked next release."
  ],
  "stats": {
   "files": 5,
   "added": 133,
   "removed": 51
  }
 },
 {
  "v": "5.2.3",
  "title": "Compact Voice ATIS",
  "date": "2026-06-26",
  "sha": "4c11a2e",
  "prev": "13b2d6f",
  "summary": "shrink voice ATIS to inline pill + kill block-internal gap (v5.2.3)",
  "commits": 1,
  "items": [],
  "notes": [
   "Replace class=\"raw-text\" with class=\"atis-content\" on #rawAtis. New .atis-content rule explicitly zeroes padding / margin / background / font / white-space and resets to inherit. No phantom inheritance.",
   "Add display:block, min-height:0, height:auto on .atis-block as a safety net in case any parent is stretch-flexing children.",
   "Voice ATIS card: was a full-width 3-row card (label / freq / detail with 10px-12px padding, 16px freq font). Now a compact inline-flex pill — single line, label · freq · optional detail, ~30px tall. Restructured the rendered HTML to use <span> children so it lays out inline naturally. Net effect: KIAH atis-block collapses to natural content height (no mystery gap), KSFO voice fallback shrinks from ~140px tall to ~30px."
  ],
  "stats": {
   "files": 5,
   "added": 41,
   "removed": 28
  }
 },
 {
  "v": "5.2.2",
  "title": "Tighter D-ATIS Layout",
  "date": "2026-06-26",
  "sha": "13b2d6f",
  "prev": "913292e",
  "summary": "eliminate D-ATIS vertical whitespace (v5.2.2)",
  "commits": 2,
  "items": [],
  "notes": [],
  "stats": {
   "files": 5,
   "added": 40,
   "removed": 23
  }
 },
 {
  "v": "5.2.1",
  "title": "Compact D-ATIS",
  "date": "2026-06-26",
  "sha": "913292e",
  "prev": "9c1c83c",
  "summary": "drop broken atis.guru iframe + compact D-ATIS layout (v5.2.1)",
  "commits": 1,
  "items": [],
  "notes": [
   ".atis-card outer padding 16 → 10 12 12, margin-top 12 → 8",
   ".atis-block padding 12 → 8 10, margin-bottom 12 → 8, radius 10 → 8",
   ".atis-block-head margin-bottom 10 → 6, gap 10 → 8",
   ".atis-body padding 10 12 → 8 10, font 13 → 12, line-height 1.55 → 1.45",
   "Per-block letter badge shrunk 44px → 34px (was disproportionate)",
   "Top-of-card .atis-head margin-bottom 12 → 8",
   ".atis-unofficial footer margin/padding/font tightened ~30%",
   ".atis-toolbar margin-bottom 8 → 6 Net effect: ~25% less vertical space on the clowd.io path while keeping the ARRIVAL / DEPARTURE letter badges and the issued time fully legible. The fallback path is now a one-button card instead of a dead iframe staring at you."
  ],
  "stats": {
   "files": 5,
   "added": 90,
   "removed": 81
  }
 },
 {
  "v": "5.2.0",
  "title": "D-ATIS Pop-Up Buttons",
  "date": "2026-06-26",
  "sha": "9c1c83c",
  "prev": "3029260",
  "summary": "reshape D-ATIS as embedded iframe + popup buttons (v5.2.0)",
  "commits": 1,
  "items": [],
  "notes": [],
  "stats": {
   "files": 6,
   "added": 255,
   "removed": 410
  }
 },
 {
  "v": "5.1.6",
  "title": "More D-ATIS Sources",
  "date": "2026-06-26",
  "sha": "3029260",
  "prev": "d11f3ea",
  "summary": "multi-source D-ATIS fallback chain (datis.clowd.io + atis.guru) (v5.1.6)",
  "commits": 1,
  "items": [],
  "notes": [
   "Reflects the actual source under the broadcast (\"source: datis.clowd.io\" vs \"source: atis.guru\") so the pilot can see which feed they're looking at.",
   "Default footer wording broadened to \"datis.clowd.io / atis.guru\". Net effect:",
   "All US D-ATIS airports (KDFW, KJFK, KLAX, KORD, KSFO, KATL, KMIA, etc.) should now reliably populate via clowd.io.",
   "Non-US airports (RCTP, RJBB, RJAA, VHHH) still depend on atis.guru and may still fail if the IP block is in place. The diagnostic line now makes it clear that atis.guru is the blocker, not us. Honest scope note: no free global D-ATIS source exists. Reliable non-US coverage would require a paid feed (Jeppesen / Lido) or atis.guru granting us explicit API access. The unavailable card already directs the pilot to the voice ATIS frequency from the local DB for those cases."
  ],
  "stats": {
   "files": 5,
   "added": 152,
   "removed": 70
  }
 },
 {
  "v": "5.1.5",
  "title": "More Reliable D-ATIS",
  "date": "2026-06-26",
  "sha": "d11f3ea",
  "prev": "6759fc1",
  "summary": "spoof a full real-browser fetch + diagnostic status surface (v5.1.5)",
  "commits": 1,
  "items": [],
  "notes": [
   "Replace the UA with a complete real Chrome-on-macOS string and add the full set of Sec-Fetch-* / Accept-* / Cache-Control / Referer headers a real navigation would send. Follow redirects.",
   "Forward the upstream HTTP status and a 'detail' string in the soft- fail response so the client can distinguish blocked / down / 404 / parse-miss.",
   "Log the parse-miss body length and a snippet to Vercel logs so we can iterate on new layouts without flooding stdout. Frontend:",
   "renderAtis() now branches on the upstream status: 403/401 → \"blocked by source\" + direct link to atis.guru/<icao> 5xx     → \"source is down\" 404     → \"not on the feed\" parse-miss with body bytes → \"page returned but no ATIS section\" generic → existing \"doesn't broadcast D-ATIS\" message + voice freq",
   "Shows a tiny \"Upstream: HTTP 403 · 4521B\" diagnostic line below the Retry button so we (and the user) can see exactly what's failing."
  ],
  "stats": {
   "files": 5,
   "added": 64,
   "removed": 21
  }
 },
 {
  "v": "5.1.4",
  "title": "Voice ATIS Frequency Shown",
  "date": "2026-06-26",
  "sha": "6759fc1",
  "prev": "07cdc75",
  "summary": "show voice ATIS frequency when D-ATIS is unavailable (v5.1.4)",
  "commits": 1,
  "items": [],
  "notes": [
   "Explains why: 'KMHR does not appear to broadcast D-ATIS. D-ATIS coverage is limited to ~100 major US airports via the FAA Datalink feed.'",
   "Looks up the airport's voice ATIS frequency in the bundled airportfrequencies.js (lookupFrequencies) and displays it prominently as 'Tune the voice ATIS instead: 118.325 MHz'",
   "Falls back to AWOS frequency if there's no ATIS entry",
   "Distinguishes a network-error case ('Couldn't reach the D-ATIS source — tap Retry') from an unknown-airport case Also corrects the credibility footer wording — atis.guru does in fact carry many non-FAA feeds (RCTP works), so the old 'non-US airports may be unavailable' wording was misleading."
  ],
  "stats": {
   "files": 4,
   "added": 39,
   "removed": 10
  }
 },
 {
  "v": "5.1.3",
  "title": "D-ATIS Loads with the Airport",
  "date": "2026-06-26",
  "sha": "07cdc75",
  "prev": "28f57a6",
  "summary": "parse FAA-combined ATIS layouts + auto-load on airport change (v5.1.3)",
  "commits": 1,
  "items": [],
  "notes": [
   "Section heading regex now accepts Arrival/Departure/Combined ATIS, bare ATIS, and D-ATIS, but requires the heading to be the entire trimmed line (so 'ATIS.guru Home' and 'D-ATIS for KSFO' are not treated as section starts)",
   "Block parser also recognises the FAA 'INFORMATION X' letter pattern, not just the '<STATION> ARR ATIS X' pattern",
   "New fallback when no recognised heading is found at all: scan the whole cleaned page for an ATIS letter and return whatever clean text remains as a single block, after trimming the obvious page chrome before the first STATION/ATIS/INFORMATION mention Unit-tested against:",
   "RCTP (split Arrival Q + Departure L) — still parses correctly",
   "KDFW (single ATIS, INFORMATION L) — now returns the single block",
   "METAR-only page — correctly returns null",
   "KSFO-style page with no section heading — fallback recovers the letter Also: auto-load D-ATIS in loadData() the moment a new airport is selected (from search, history chip, dashboard tap), instead of waiting until the user opens the D-ATIS pill. secureFetch's 5-min cache means repeated airport-switching doesn't pile on backend calls."
  ],
  "stats": {
   "files": 4,
   "added": 95,
   "removed": 43
  }
 },
 {
  "v": "5.1.2",
  "title": "Arrival / Departure ATIS",
  "date": "2026-06-26",
  "sha": "28f57a6",
  "prev": "f6fab2d",
  "summary": "parse atis.guru HTML properly + split Arrival/Departure (v5.1.2)",
  "commits": 1,
  "items": [],
  "notes": [
   "Decode HTML entities AFTER tag stripping so &#xA; becomes real \\n and &#x9; becomes real \\t",
   "Convert block-level tags to newlines before stripping so section boundaries survive",
   "New parseAtisPage() finds the 'Arrival ATIS' and 'Departure ATIS' section headings, extracts the issued timestamp, the ATIS letter, and the body of each; drops METAR/TAF sections (we render those on the other pills) and the 'An unhandled error has occurred' footer",
   "Response now returns structured { arrival, departure, single, raw } fields. raw is kept as a flat composed string for copy-paste Frontend (app.js + styles.css):",
   "renderAtis() builds one .atis-block per Arrival/Departure with its own letter badge, issued time, and pre-formatted body",
   "Top-of-card badge collapses to a small ICAO chip when separate blocks are shown (gets .has-blocks class) so we don't double up",
   "Falls back to the existing single-text rendering when only one broadcast or only a raw blob is available Verified against the RCTP page from the screenshot: parser correctly yields Arrival ATIS Q + Departure ATIS L with clean line-broken bodies and drops the page chrome and embedded METAR/TAF."
  ],
  "stats": {
   "files": 6,
   "added": 296,
   "removed": 65
  }
 },
 {
  "v": "5.1.1",
  "title": "D-ATIS Preview",
  "date": "2026-06-26",
  "sha": "f6fab2d",
  "prev": "335bd16",
  "summary": "D-ATIS preview pane via atis.guru proxy (v5.1.1)",
  "commits": 1,
  "items": [],
  "notes": [
   "New D-ATIS pill on the Weather tab next to METAR / TAF",
   "New #weather-atis-pane with a big letter badge (Information ALPHA…), issued/age line, raw broadcast block, and a mandatory \"Unofficial, source: atis.guru\" footer",
   "Lazy fetch on first pill-open per airport. _atisLoadedFor is reset whenever the active airport changes (hooked into loadData)",
   "secureFetch reused unchanged (5-min cache, 429 backoff) ATIS is intentionally NOT fetched eagerly in loadData() and NOT shown on dashboard cards — avoids burning rate-limit budget on a flaky source for users who never open the pill."
  ],
  "stats": {
   "files": 6,
   "added": 411,
   "removed": 15
  }
 },
 {
  "v": "5.1.0",
  "title": "Fairer Usage Limits",
  "date": "2026-06-26",
  "sha": "335bd16",
  "prev": "30ca5cc",
  "summary": "rate-limit per access code instead of per IP (v5.1.0)",
  "commits": 1,
  "items": [],
  "notes": [],
  "stats": {
   "files": 4,
   "added": 49,
   "removed": 21
  }
 },
 {
  "v": "5.0.6",
  "title": "Gentler Dashboard Refresh",
  "date": "2026-06-26",
  "sha": "30ca5cc",
  "prev": "5c00d09",
  "summary": "slow dashboard auto-refresh from 5 min to 20 min (v5.0.6)",
  "commits": 1,
  "items": [],
  "notes": [
   "48 × 3 = 144 calls/hr → comfortably under the 200/hr limit",
   "METAR validity is ~60 min, so 20-min refresh is plenty fresh",
   "User can still tap Refresh manually any time for a forced update Introduce MULTI_REFRESH_MS as the single source of truth so the cadence is set in one place across all 4 call sites."
  ],
  "stats": {
   "files": 4,
   "added": 13,
   "removed": 9
  }
 },
 {
  "v": "5.0.5",
  "title": "Fewer Rate-Limit Errors",
  "date": "2026-06-26",
  "sha": "5c00d09",
  "prev": "a6af2a5",
  "summary": "429 retry with backoff + lower dashboard concurrency (v5.0.5)",
  "commits": 1,
  "items": [],
  "notes": [],
  "stats": {
   "files": 4,
   "added": 28,
   "removed": 7
  }
 },
 {
  "v": "5.0.4",
  "title": "Smoother Dashboard Loading",
  "date": "2026-06-26",
  "sha": "a6af2a5",
  "prev": "fc8c6c7",
  "summary": "throttle dashboard fetches to avoid AVWX 429 rate limit (v5.0.4)",
  "commits": 1,
  "items": [],
  "notes": [],
  "stats": {
   "files": 4,
   "added": 21,
   "removed": 9
  }
 },
 {
  "v": "5.0.3",
  "title": "Dashboard Map Pans Properly",
  "date": "2026-06-26",
  "sha": "fc8c6c7",
  "prev": "60b5f27",
  "summary": "stop tab-swipe from hijacking pan gestures on dashboard map (v5.0.3)",
  "commits": 1,
  "items": [],
  "notes": [],
  "stats": {
   "files": 4,
   "added": 8,
   "removed": 5
  }
 },
 {
  "v": "5.0.2",
  "title": "Update Popup Scrolls",
  "date": "2026-06-26",
  "sha": "60b5f27",
  "prev": "bafa649",
  "summary": "make What's New popup scrollable so Got it button stays reachable (v5.0.2)",
  "commits": 2,
  "items": [],
  "notes": [],
  "stats": {
   "files": 4,
   "added": 18,
   "removed": 6
  }
 },
 {
  "v": "5.0.1",
  "title": "Dashboard Grouping",
  "date": "2026-06-26",
  "sha": "bafa649",
  "prev": "c5503e1",
  "summary": "bump version to v5.0.1 with new What's New popup",
  "commits": 1,
  "items": [],
  "notes": [
   "Grouping (None / Country / Continent / Custom)",
   "Collapsible sections + Favourites pin",
   "Dashboard Map view (Leaflet pins by flight rules)",
   "Custom groups with per-card folder picker (cloud-synced)",
   "Per-card RainViewer radar overlay (detailed cards)",
   "Colour-coded TAF formatting",
   "Visible error state when METAR fetch fails",
   "iPad / desktop section layout fix Updates window.APP_VERSION, the cache version, the WHATS_NEW popup content, the launchScreen placeholder, and the WHATS_NEW title."
  ],
  "stats": {
   "files": 3,
   "added": 33,
   "removed": 13
  }
 },
 {
  "v": "4.9.8",
  "title": "Favourites Layout Fix",
  "date": "2026-06-26",
  "sha": "c5503e1",
  "prev": "3596531",
  "summary": "stack sections full-width when Favourites is pinned (v4.9.8)",
  "commits": 1,
  "items": [],
  "notes": [],
  "stats": {
   "files": 4,
   "added": 11,
   "removed": 5
  }
 },
 {
  "v": "4.9.7",
  "title": "Clear Dashboard Errors",
  "date": "2026-06-26",
  "sha": "3596531",
  "prev": "1d5b5ff",
  "summary": "surface dashboard fetch errors instead of stuck Loading (v4.9.7)",
  "commits": 1,
  "items": [],
  "notes": [],
  "stats": {
   "files": 5,
   "added": 44,
   "removed": 4
  }
 },
 {
  "v": "4.9.6",
  "title": "Radar on Dashboard Cards",
  "date": "2026-06-26",
  "sha": "1d5b5ff",
  "prev": "1cfdca7",
  "summary": "per-card RainViewer radar overlay on detailed cards (v4.9.6)",
  "commits": 1,
  "items": [],
  "notes": [
   "RainViewer's free public weather-maps.json is fetched once and cached for 10 minutes, then re-used by every card on the page.",
   "Mini-maps are LAZY — Leaflet only initialises when the user taps Show radar. Tap again to hide; the instance is reused.",
   "Stale instances are torn down on every dashboard re-render so the Map of L.Map references can't leak across DOM resets.",
   "All interactions on the mini-map (drag, zoom, scroll) are disabled, it's a static snapshot — the full Map view (4.9.4) is for browsing. Radar stays collapsed by default to protect data, battery, and tile quota for users on cellular."
  ],
  "stats": {
   "files": 5,
   "added": 163,
   "removed": 7
  }
 },
 {
  "v": "4.9.5",
  "title": "Custom Dashboard Groups",
  "date": "2026-06-26",
  "sha": "1cfdca7",
  "prev": "5640c6e",
  "summary": "custom dashboard groups (v4.9.5)",
  "commits": 1,
  "items": [],
  "notes": [
   "Settings → Dashboard Groups: create, rename, delete groups",
   "Each dashboard card gets a 📁 button that opens a multi-select modal of groups (checkboxes). Airports already in a group show a blue ring on the folder icon.",
   "Custom mode renders one section per non-empty group, then an 'Ungrouped' section at the bottom for unassigned airports.",
   "All sections remain collapsible (chevron / shift-click / long-press) and the Favourites pinned section still sits on top. Storage: efb_dash_custom_groups = { groups: [{id,name,icaos[]}] }, cloud-synced via Storage.set (the same path the airport list uses), so groups appear on every device once Cloud Backup is enabled."
  ],
  "stats": {
   "files": 5,
   "added": 343,
   "removed": 7
  }
 },
 {
  "v": "4.9.4",
  "title": "Dashboard Map View",
  "date": "2026-06-26",
  "sha": "5640c6e",
  "prev": "d3dc865",
  "summary": "dashboard map view (v4.9.4)",
  "commits": 1,
  "items": [],
  "notes": [],
  "stats": {
   "files": 5,
   "added": 249,
   "removed": 5
  }
 },
 {
  "v": "4.9.3",
  "title": "Group by Continent",
  "date": "2026-06-26",
  "sha": "d3dc865",
  "prev": "c420f0a",
  "summary": "continent grouping mode for dashboard (v4.9.3)",
  "commits": 1,
  "items": [],
  "notes": [],
  "stats": {
   "files": 5,
   "added": 67,
   "removed": 11
  }
 },
 {
  "v": "4.9.2",
  "title": "Collapsible Country Sections",
  "date": "2026-06-26",
  "sha": "c420f0a",
  "prev": null,
  "summary": "collapsible country sections + pinned Favourites group (v4.9.2)",
  "commits": 1,
  "items": [],
  "notes": [
   "Click header to toggle that section",
   "Shift-click or long-press (600ms) toggles all",
   "Collapsed state persists in localStorage.efb_dash_group_collapsed",
   "Chevron rotates to indicate state Add a star button to every dashboard card to pin/unpin the airport. Any pinned airports float to a dedicated 'Favourites' pseudo-group at the top of the dashboard, independent of the country grouping mode, so they are always visible without scrolling. Favourites are stored in the existing efb_favorites list (cloud-synced when Cloud Backup is on). Reorder is now only available in pure flat mode (no favourites pinned, no country grouping) because mixed-section drag is out of scope."
  ],
  "stats": null
 }
];

// Version History groups: one per minor version, newest first.
window.RELEASE_GROUPS = {
 "5.73": {
  "title": "Call ATIS and AWOS",
  "highlights": [
   "📞 ATIS, AWOS and ASOS by telephone (US)",
   "📻 Official frequencies for the US and Taiwan",
   "💨 The reported wind moves on the map"
  ]
 },
 "5.72": {
  "title": "DA40 labs up to date",
  "highlights": [
   "🛩️ All DA40 labs corrected and extended",
   "🛬 New labs: landing gear and engine bay",
   "🌐 A link to the DA40 Systems Lab"
  ]
 },
 "5.71": {
  "title": "Your last report stays",
  "highlights": [
   "📡 The last METAR and TAF stay without a connection",
   "🚦 GO only when everything is known"
  ]
 },
 "5.70": {
  "title": "One DA40 flight, step by step",
  "highlights": [
   "🛫 A DA40 flight in 61 steps",
   "📋 DA40 numbers and checks",
   "🛩️ All DA40 labs updated"
  ]
 },
 "5.69": {
  "title": "Finishing touches on the startup films",
  "highlights": [
   "🔢 The app version on every startup film (in testing)"
  ]
 },
 "5.68": {
  "title": "Easier to read and use",
  "highlights": [
   "🌤 Large figures on the METAR tab",
   "📋 Dashboard as a list",
   "🔍 Find an airport by name",
   "↔️ METAR and TAF side by side"
  ]
 },
 "5.67": {
  "title": "Three more startup films",
  "highlights": [
   "🎬 Short final, Spool-up and From orbit (in testing)"
  ]
 },
 "5.66": {
  "title": "Startup films",
  "highlights": [
   "🎬 Startup films (in testing)"
  ]
 },
 "5.65": {
  "title": "PIREPs and TFRs",
  "highlights": [
   "⛔ TFRs on the map",
   "✈️ PIREPs on the map"
  ]
 },
 "5.64": {
  "title": "DA40 navigation lab",
  "highlights": [
   "🧭 G1000 instrument and navigation lab"
  ]
 },
 "5.63": {
  "title": "Map styles",
  "highlights": [
   "🗺️ Satellite and FAA charts on the map",
   "🖥️ Map window on iPad and computer"
  ]
 },
 "5.62": {
  "title": "Learn & DA40",
  "highlights": [
   "📚 Compact Learn",
   "🛩️ DA40 systems",
   "🛩️ More DA40 systems"
  ]
 },
 "5.61": {
  "title": "Settings & Help",
  "highlights": [
   "⚙ Settings & Help in one place"
  ]
 },
 "5.60": {
  "title": "Learn & Tabs",
  "highlights": [
   "📚 Learn box in Tools",
   "🗂️ Arrange your tabs"
  ]
 },
 "5.59": {
  "title": "Tools Update",
  "highlights": [
   "🧰 Tools updated"
  ]
 },
 "5.57": {
  "title": "User Feature Update",
  "highlights": [
   "✨ User feature update",
   "🔧 Admin feature update"
  ]
 },
 "5.56": {
  "title": "Wishing Pond",
  "highlights": [
   "🪙 Wishing pond: tell the admin what you'd like next"
  ]
 },
 "5.55": {
  "title": "Airport Cameras",
  "highlights": [
   "🛩️ Airport cameras on the map",
   "👆 iPhone-style swiping"
  ]
 },
 "5.54": {
  "title": "Swiping and Map Webcams",
  "highlights": [
   "👆 Smoother swiping between tabs",
   "📷 Webcams on the map"
  ]
 },
 "5.53": {
  "title": "Theme Startup Update",
  "highlights": [
   "🛫 Theme startup update"
  ]
 },
 "5.52": {
  "title": "Themes Update",
  "highlights": [
   "🎨 Themes update"
  ]
 },
 "5.51": {
  "title": "Light Mode",
  "highlights": [
   "☀️ Light mode for bright sun: Dark / Light / Auto in Look & feel"
  ]
 },
 "5.50": {
  "title": "Redesigned Themes",
  "highlights": [
   "🎨 Five themes redesigned and three new ones: Aurora Glass, Golden Hour and Graphite"
  ]
 },
 "5.49": {
  "title": "TEMPO Wind on the Wind Rose",
  "highlights": [
   "🌬️ A dashed arrow for TEMPO or PROB wind in the large wind rose, red when over your crosswind limit"
  ]
 },
 "5.48": {
  "title": "Wind Rose at a Forecast Time",
  "highlights": [
   "🕒 Tap the wind rose to see the TAF wind on your runway at +1 to +24 hours, with TEMPO gusts and a better-runway hint"
  ]
 },
 "5.47": {
  "title": "Runway Wind on the Dashboard",
  "highlights": [
   "🛬 The likely runway and its crosswind on every Dashboard card, against your limit"
  ]
 },
 "5.46": {
  "title": "Crosswind Limit Arcs",
  "highlights": [
   "🔴 Optional red arcs on the wind rose for directions over your crosswind limit"
  ]
 },
 "5.45": {
  "title": "A Sharper Wind Rose",
  "highlights": [
   "🧭 Sharp compass card with runway numbers",
   "💨 Headwind and crosswind arrows on the runway",
   "🔍 Tap the rose for a large view"
  ]
 },
 "5.44": {
  "title": "Settings, Reorganised",
  "highlights": [
   "⚙️ Settings is a short menu of six groups",
   "👀 Current values shown at a glance"
  ]
 },
 "5.43": {
  "title": "Theme Update",
  "highlights": [
   "🎨 Updates to the app themes"
  ]
 },
 "5.42": {
  "title": "Admin Theme Control",
  "highlights": [
   "🎨 Admin can hide themes for everyone or for one user"
  ]
 },
 "5.41": {
  "title": "Map Wraps Around",
  "highlights": [
   "🌏 Swipe the map either way round the world",
   "🧭 Pacific dashboards open across the Pacific"
  ]
 },
 "5.40": {
  "title": "SIGMET & AIRMET Details",
  "highlights": [
   "🗺️ Tap a SIGMET / AIRMET area for time, levels, area and your airports inside"
  ]
 },
 "5.39": {
  "title": "Warning Pop-up Switch",
  "highlights": [
   "⚠️ Turn warning pop-ups on or off in Settings",
   "🚦 GO/NO-GO day marker in half-hour time zones"
  ]
 },
 "5.38": {
  "title": "US & Taiwan Warnings",
  "highlights": [
   "🇺🇸 National Weather Service warnings at US airports",
   "📝 Full text of Taiwan warnings",
   "🔔 One-time pop-up when an airport has a warning"
  ]
 },
 "5.37": {
  "title": "Official Warnings",
  "highlights": [
   "⚠️ Official warnings for Hong Kong and Taiwan airports"
  ]
 },
 "5.36": {
  "title": "Your Time Zone",
  "highlights": [
   "🕑 Times in UTC, airport local or phone time"
  ]
 },
 "5.35": {
  "title": "Official Weather Links",
  "highlights": [
   "🌦️ Official weather service link on each airport page"
  ]
 },
 "5.34": {
  "title": "Rush Hour",
  "highlights": [
   "🛫 Runway scene Rush: a movement about every 30 s"
  ]
 },
 "5.33": {
  "title": "More Admins",
  "highlights": [
   "🔑 Admins with their own login and permissions"
  ]
 },
 "5.32": {
  "title": "Likely Runway",
  "highlights": [
   "🛬 Likely runway now and over the next 24 h on the METAR wind card"
  ]
 },
 "5.31": {
  "title": "Token Renewal Reminder",
  "highlights": [
   "🔑 Admin is reminded before the aircraft-upload token expires"
  ]
 },
 "5.30": {
  "title": "Aircraft Uploads from the Admin Console",
  "highlights": [
   "✈️ Admin adds and deletes aircraft from the admin console"
  ]
 },
 "5.29": {
  "title": "Better or Worse at a Glance",
  "highlights": [
   "↗️ Better / worse arrows in the METAR key row",
   "✈️ Admin can hide or show aircraft for everyone"
  ]
 },
 "5.28": {
  "title": "Compare the Models",
  "highlights": [
   "🧮 Five weather models side by side in the 24H trend",
   "🚦 Agreement row and the model closest to the METAR"
  ]
 },
 "5.27": {
  "title": "Raw First on Every Screen",
  "highlights": [
   "📄 iPad and desktop get the phone's raw-first METAR and TAF",
   "🖥️ iPad landscape and desktop: the whole briefing on one screen"
  ]
 },
 "5.26": {
  "title": "How Good Was the TAF?",
  "highlights": [
   "📊 TAF track record: the last 24 hours, hour by hour",
   "📅 7-day summary of how often the TAF was right"
  ]
 },
 "5.25": {
  "title": "Weather Around You on the Map",
  "highlights": [
   "⚠️ SIGMET and AIRMET areas on the dashboard map",
   "📍 Every weather station nearby, not just your airports"
  ]
 },
 "5.24": {
  "title": "Special Aircraft & Manufacturers",
  "highlights": [
   "✨ 21 special aircraft, from the Beluga to the B-29",
   "🏭 Group aircraft by manufacturer",
   "📊 New users are offered the Dashboard"
  ]
 },
 "5.23": {
  "title": "Special Aircraft & Admin Setup",
  "highlights": [
   "✨ Special aircraft group for any airline, carrier or air force",
   "🎛 Your admin can set up your settings for you"
  ]
 },
 "5.22": {
  "title": "Arrange the Dashboard",
  "highlights": [
   "⇅ Put dashboard airports and groups in your own order, in any grouping"
  ]
 },
 "5.21": {
  "title": "Aircraft Search & Snowmen",
  "highlights": [
   "🔍 Search aircraft by name in Startup Aircraft and the runway scene",
   "⛄ Two different snowmen with a smoother fight, fall and rebuild"
  ]
 },
 "5.20": {
  "title": "Aircraft Types & Favorites",
  "highlights": [
   "🗂️ Group the aircraft pickers by airline or by type",
   "⭐ Favorite aircraft for the launch screen and the runway scene"
  ]
 },
 "5.19": {
  "title": "Live Weather & Tower",
  "highlights": [
   "🌦️ Rain, snow, storms, fog and wind over the app from the loaded airport's METAR",
   "🗼 Runway tower and a windsock that shows the real wind; snowball fight finale"
  ]
 },
 "5.18": {
  "title": "China Airlines & STARLUX",
  "highlights": [
   "✈️ 16 China Airlines and STARLUX aircraft for the launch screen and runway scene",
   "🏠 METAR GO logo top-left on iPad and computers: tap to go back to the dashboard"
  ]
 },
 "5.17": {
  "title": "Runway Scene",
  "highlights": [
   "🛬 A runway along the bottom of the screen in every theme, with occasional landings and takeoffs from the fleet"
  ]
 },
 "5.16": {
  "title": "EVA Air Fleet & Shuffle",
  "highlights": [
   "✈️ 11 EVA Air aircraft and liveries on the launch screen: One, Shuffle picks or Surprise me"
  ]
 },
 "5.15": {
  "title": "Choose Your Aircraft",
  "highlights": [
   "✈️ Pick the aircraft on the launch screen, or random each launch"
  ]
 },
 "5.14": {
  "title": "Compact Phone View",
  "highlights": [
   "📄 Raw METAR and key numbers first on phones; decoded cards one tap away; cleaner dashboard"
  ]
 },
 "5.13": {
  "title": "Report a Problem",
  "highlights": [
   "⚑ Report wrong data or a bug from any airport card or Settings; see the admin's replies under My reports"
  ]
 },
 "5.12": {
  "title": "Announcements",
  "highlights": [
   "📣 News from the admin at the bottom of the screen; maintenance page says when the app is back"
  ]
 },
 "5.11": {
  "title": "Compare Sources",
  "highlights": [
   "⚖️ Tap the category badge: METAR, TAF, MOS and model side by side for the next 12 hours, disagreements marked",
   "🔄 Forgot your Backup Code? Restore on a new phone with just your access code"
  ]
 },
 "5.10": {
  "title": "MOS Guidance",
  "highlights": [
   "📈 MOS pill for US airports: hourly flight-category strip for the next 25 hours, plus the next days",
   "Tap a time to see the guidance decoded: wind, visibility, ceiling, sky, temperature",
   "Fix: MOS no longer turns into a dashboard card after switching airports",
   "🕒 MOS, 24H TREND and WINDS show how old their data is",
   "MOS follows your units and says when the weather improves",
   "MOS how-to guide, NOW line and clearer summaries; WINDS names its model"
  ]
 },
 "5.9": {
  "title": "Winds Aloft",
  "highlights": [
   "WINDS table in the Weather tab: wind and temperature from 3,000 ft to FL390 for the next 24 hours",
   "Tidier Version History, grouped by version",
   "📷 Webcams link on the dashboard map (moved from the Map tab)",
   "Switch the WINDS table between four forecast models; dashed boxes where they disagree",
   "0°C freezing-level row, ❄ moist-icing marker and Sources & method notes",
   "Smoother map window and launch; 24H trend winds use the WINDS data",
   "INFO: magnetic variation and links to the Chart Supplement, FAA charts and official AIPs",
   "Official AIP links for 14 countries/regions on the EVA Air network",
   "Faster winds aloft: loads with the trend and is kept on the device",
   "Accuracy fixes: 0 °C density altitude, wind units in checks, TAF period card",
   "🎄 Christmas Edition: Christmas theme with snow options, snowball fight and decorations",
   "Full-height screen on iPhone (status bar in the theme colour)"
  ]
 },
 "5.8": {
  "title": "Full-Screen Map",
  "highlights": [
   "Dashboard map opens in its own window on iPhone",
   "24H trend: “Est. category” label",
   "Tidier UTC clock badge and forecast step buttons"
  ]
 },
 "5.7": {
  "title": "Trend, Route & AWC",
  "highlights": [
   "24H Trend tab with rain, storms, icing and pressure",
   "Map forecast slider and route briefing",
   "Go / No-Go timeline and pre-flight briefing",
   "AWC quick links, settings sync, one-tap updates"
  ]
 },
 "5.6": {
  "title": "Weather Cams & My Resources",
  "highlights": [
   "FAA weather cams in the app",
   "Live AWOS fixes",
   "My Resources box and tap-to-update"
  ]
 },
 "5.5": {
  "title": "Faster Dashboard",
  "highlights": [
   "Instant dashboard load",
   "Forecast on every card and a CLOCK tab",
   "SIGMET / AIRMET fix"
  ]
 },
 "5.4": {
  "title": "Dashboard on Launch",
  "highlights": [
   "Opens on your dashboard",
   "Per-user usage counter",
   "Tidier settings on iPhone"
  ]
 },
 "5.3": {
  "title": "US D-ATIS Source",
  "highlights": [
   "atis.info as the main US D-ATIS source"
  ]
 },
 "5.2": {
  "title": "Compact D-ATIS",
  "highlights": [
   "D-ATIS pop-up buttons",
   "Tighter D-ATIS and voice ATIS layout"
  ]
 },
 "5.1": {
  "title": "D-ATIS Arrives",
  "highlights": [
   "D-ATIS preview in the Weather tab",
   "Arrival / departure split and more sources",
   "Voice ATIS frequency when there is no D-ATIS",
   "Fairer usage limits"
  ]
 },
 "5.0": {
  "title": "Dashboard Grouping",
  "highlights": [
   "Group the dashboard by country, continent or your own groups",
   "Fewer rate-limit errors, gentler refresh",
   "Dashboard map pans properly"
  ]
 },
 "4.9": {
  "title": "Dashboard Map & Groups",
  "highlights": [
   "Dashboard map view",
   "Custom groups and collapsible sections",
   "Radar on dashboard cards"
  ]
 }
};
