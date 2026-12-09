// METAR GO — startup aircraft list (Settings → Visuals → Startup Aircraft).
// Everything for startup aircraft lives in this folder (see README.md):
// One folder per airline (eva-air/, china-airlines/, starlux/) and special/ for special aircraft; in each:
//   <name>.png         the original you uploaded (kept as the source; the app never downloads it)
//   launch/<name>.webp 640 px launch-screen image (~15–20 KB)
//   thumb/<name>.webp  320 px picture for the Settings picker (~5 KB)
//
// One line per aircraft:
//   id      short unique name saved on users' devices: don't rename it once live
//   airline airline / carrier / air force: groups the picker (airline chips + headings)
//   type    aircraft type shown on the card
//   livery  optional special-livery name
//   src     launch image;  thumb = picker image (optional: falls back to src)
//   special optional: true = special aircraft (any airline, carrier or air force): grouped under "Special"
//   family  optional: type group when grouping by type (otherwise worked out from type)
//   maker   optional: manufacturer when grouping by maker (otherwise Airbus/Boeing worked out from type)
// The FIRST entry is the fallback aircraft (missing image, unknown id). Keep a comma between entries.
window.LAUNCH_AIRCRAFT = [
    { id: 'eva-787',              airline: 'EVA Air', type: '787-9',     src: '/aircraft/eva-air/launch/eva-b787-9.webp',                  thumb: '/aircraft/eva-air/thumb/eva-b787-9.webp' },
    { id: 'eva-787-10',           airline: 'EVA Air', type: '787-10',    src: '/aircraft/eva-air/launch/eva-b787-10.webp',                 thumb: '/aircraft/eva-air/thumb/eva-b787-10.webp' },
    { id: 'eva-777',              airline: 'EVA Air', type: '777-300ER', src: '/aircraft/eva-air/launch/eva-b777-300er.webp',              thumb: '/aircraft/eva-air/thumb/eva-b777-300er.webp' },
    { id: 'eva-a333',             airline: 'EVA Air', type: 'A330-300',  src: '/aircraft/eva-air/launch/eva-a333.webp',                    thumb: '/aircraft/eva-air/thumb/eva-a333.webp' },
    { id: 'eva-a321',             airline: 'EVA Air', type: 'A321',      src: '/aircraft/eva-air/launch/eva-a321.webp',                    thumb: '/aircraft/eva-air/thumb/eva-a321.webp' },
    { id: 'eva-777f',             airline: 'EVA Air', type: '777F',      livery: 'Cargo',              src: '/aircraft/eva-air/launch/eva-b777f.webp',                 thumb: '/aircraft/eva-air/thumb/eva-b777f.webp' },
    { id: 'eva-777-besties',      airline: 'EVA Air', type: '777-300ER', livery: 'Besties Jet',        src: '/aircraft/eva-air/launch/eva-b777-besties-jet.webp',      thumb: '/aircraft/eva-air/thumb/eva-b777-besties-jet.webp' },
    { id: 'eva-777-lolly',        airline: 'EVA Air', type: '777-300ER', livery: 'Lolly Jet',          src: '/aircraft/eva-air/launch/eva-b777-lolly-jet.webp',        thumb: '/aircraft/eva-air/thumb/eva-b777-lolly-jet.webp' },
    { id: 'eva-a333-celebration', airline: 'EVA Air', type: 'A330-300',  livery: 'Celebration Flight', src: '/aircraft/eva-air/launch/eva-a333-celebration-flight.webp', thumb: '/aircraft/eva-air/thumb/eva-a333-celebration-flight.webp' },
    { id: 'eva-a333-joyful',      airline: 'EVA Air', type: 'A330-300',  livery: 'Joyful Dream',       src: '/aircraft/eva-air/launch/eva-a333-joyful-dream.webp',     thumb: '/aircraft/eva-air/thumb/eva-a333-joyful-dream.webp' },
    { id: 'eva-a321-pinky',       airline: 'EVA Air', type: 'A321',      livery: 'Pinky Jet',          src: '/aircraft/eva-air/launch/eva-a321-pinky-jet.webp',        thumb: '/aircraft/eva-air/thumb/eva-a321-pinky-jet.webp' },
    { id: 'eva-787-star',         airline: 'EVA Air', type: '787-9',     livery: 'Star Alliance',      src: '/aircraft/eva-air/launch/eva-b787-star-alliance.webp',    thumb: '/aircraft/eva-air/thumb/eva-b787-star-alliance.webp' },
    { id: 'cal-787',               airline: 'China Airlines', type: '787-9',                                      src: '/aircraft/china-airlines/launch/cal-b787-9.webp', thumb: '/aircraft/china-airlines/thumb/cal-b787-9.webp' },
    { id: 'cal-777',               airline: 'China Airlines', type: '777-300ER',                                  src: '/aircraft/china-airlines/launch/cal-b777-300er.webp', thumb: '/aircraft/china-airlines/thumb/cal-b777-300er.webp' },
    { id: 'cal-a350-carbon',       airline: 'China Airlines', type: 'A350-900',    livery: 'Carbon Fiber',        src: '/aircraft/china-airlines/launch/cal-a350-carbon-fiber.webp', thumb: '/aircraft/china-airlines/thumb/cal-a350-carbon-fiber.webp' },
    { id: 'cal-a350-pikachu',      airline: 'China Airlines', type: 'A350-900',    livery: 'Pikachu Jet',         src: '/aircraft/china-airlines/launch/cal-a350-pikachu-jet.webp', thumb: '/aircraft/china-airlines/thumb/cal-a350-pikachu-jet.webp' },
    { id: 'cal-777-boeing',        airline: 'China Airlines', type: '777-300ER',   livery: 'Boeing Livery',       src: '/aircraft/china-airlines/launch/cal-b777-300er-boeing.webp', thumb: '/aircraft/china-airlines/thumb/cal-b777-300er-boeing.webp' },
    { id: 'cal-a333',              airline: 'China Airlines', type: 'A330-300',                                   src: '/aircraft/china-airlines/launch/cal-a333.webp', thumb: '/aircraft/china-airlines/thumb/cal-a333.webp' },
    { id: 'cal-a333-skyteam',      airline: 'China Airlines', type: 'A330-300',    livery: 'SkyTeam',             src: '/aircraft/china-airlines/launch/cal-a333-skyteam.webp', thumb: '/aircraft/china-airlines/thumb/cal-a333-skyteam.webp' },
    { id: 'cal-a321neo',           airline: 'China Airlines', type: 'A321neo',                                    src: '/aircraft/china-airlines/launch/cal-a321neo.webp', thumb: '/aircraft/china-airlines/thumb/cal-a321neo.webp' },
    { id: 'cal-737',               airline: 'China Airlines', type: '737-800',                                    src: '/aircraft/china-airlines/launch/cal-b737-800.webp', thumb: '/aircraft/china-airlines/thumb/cal-b737-800.webp' },
    { id: 'cal-777f',              airline: 'China Airlines', type: '777F',        livery: 'Cargo',               src: '/aircraft/china-airlines/launch/cal-b777f.webp', thumb: '/aircraft/china-airlines/thumb/cal-b777f.webp' },
    { id: 'jxa-a350-1000',         airline: 'STARLUX',        type: 'A350-1000',                                  src: '/aircraft/starlux/launch/jxa-a350-1000.webp', thumb: '/aircraft/starlux/thumb/jxa-a350-1000.webp' },
    { id: 'jxa-a350-900',          airline: 'STARLUX',        type: 'A350-900',                                   src: '/aircraft/starlux/launch/jxa-a350-900.webp', thumb: '/aircraft/starlux/thumb/jxa-a350-900.webp' },
    { id: 'jxa-a339',              airline: 'STARLUX',        type: 'A330-900neo',                                src: '/aircraft/starlux/launch/jxa-a339.webp', thumb: '/aircraft/starlux/thumb/jxa-a339.webp' },
    { id: 'jxa-a321neo',           airline: 'STARLUX',        type: 'A321neo',                                    src: '/aircraft/starlux/launch/jxa-a321neo.webp', thumb: '/aircraft/starlux/thumb/jxa-a321neo.webp' },
    { id: 'jxa-a350-gold',         airline: 'STARLUX',        type: 'A350-1000',   livery: 'AirSorayama Gold',    src: '/aircraft/starlux/launch/jxa-a350-1000-airsorayama-gold.webp', thumb: '/aircraft/starlux/thumb/jxa-a350-1000-airsorayama-gold.webp' },
    { id: 'jxa-a350-silver',       airline: 'STARLUX',        type: 'A350-1000',   livery: 'AirSorayama Silver',  src: '/aircraft/starlux/launch/jxa-a350-1000-airsorayama-silver.webp', thumb: '/aircraft/starlux/thumb/jxa-a350-1000-airsorayama-silver.webp' },
    { id: 'ana-789',              airline: 'ANA',            type: '787-9',                                   src: '/aircraft/ana/launch/ana-b787-9.webp', thumb: '/aircraft/ana/thumb/ana-b787-9.webp' },
    { id: 'ana-787-10',           airline: 'ANA',            type: '787-10',                                  src: '/aircraft/ana/launch/ana-b787-10.webp', thumb: '/aircraft/ana/thumb/ana-b787-10.webp' },
    { id: 'ana-77w',              airline: 'ANA',            type: '777-300ER',                               src: '/aircraft/ana/launch/ana-b777-300er.webp', thumb: '/aircraft/ana/thumb/ana-b777-300er.webp' },
    { id: 'ana-772',              airline: 'ANA',            type: '777-200',                                 src: '/aircraft/ana/launch/ana-b777-200.webp', thumb: '/aircraft/ana/thumb/ana-b777-200.webp' },
    { id: 'ana-a380-lani',        airline: 'ANA',            type: 'A380-800',  livery: 'Flying Honu Lani',   src: '/aircraft/ana/launch/ana-a380-800-flying-honu-lani.webp', thumb: '/aircraft/ana/thumb/ana-a380-800-flying-honu-lani.webp' },
    { id: 'ana-a380-kai',         airline: 'ANA',            type: 'A380-800',  livery: 'Flying Honu Kai',    src: '/aircraft/ana/launch/ana-a380-800-flying-honu-kai.webp', thumb: '/aircraft/ana/thumb/ana-a380-800-flying-honu-kai.webp' },
    { id: 'ana-a380-la',          airline: 'ANA',            type: 'A380-800',  livery: 'Flying Honu La',     src: '/aircraft/ana/launch/ana-a380-800-flying-honu-la.webp', thumb: '/aircraft/ana/thumb/ana-a380-800-flying-honu-la.webp' },
    { id: 'ana-737',              airline: 'ANA',            type: '737-800',                                 src: '/aircraft/ana/launch/ana-b737-800.webp', thumb: '/aircraft/ana/thumb/ana-b737-800.webp' },
    { id: 'ana-737-furusato',     airline: 'ANA',            type: '737-800',   livery: 'Furusato Jet',       src: '/aircraft/ana/launch/ana-b737-800-furusato-jet.webp', thumb: '/aircraft/ana/thumb/ana-b737-800-furusato-jet.webp' },
    { id: 'ana-a320neo',          airline: 'ANA',            type: 'A320neo',                                 src: '/aircraft/ana/launch/ana-a320neo.webp', thumb: '/aircraft/ana/thumb/ana-a320neo.webp' },
    { id: 'ana-767-chiikawa',     airline: 'ANA',            type: '767-300',   livery: 'Chiikawa Jet',       src: '/aircraft/ana/launch/ana-b767-300-chiikawa-jet.webp', thumb: '/aircraft/ana/thumb/ana-b767-300-chiikawa-jet.webp' },
    { id: 'ana-789-pikachu',      airline: 'ANA',            type: '787-9',     livery: 'Pikachu Jet',        src: '/aircraft/ana/launch/ana-b787-9-pikachu-jet.webp', thumb: '/aircraft/ana/thumb/ana-b787-9-pikachu-jet.webp' },
    { id: 'ana-789-pokemon-green',airline: 'ANA',            type: '787-9',     livery: 'Green Pokémon Jet',  src: '/aircraft/ana/launch/ana-b787-9-green-pokemon-jet.webp', thumb: '/aircraft/ana/thumb/ana-b787-9-green-pokemon-jet.webp' },
    { id: 'ana-789-star',         airline: 'ANA',            type: '787-9',     livery: 'Star Alliance',      src: '/aircraft/ana/launch/ana-b787-9-star-alliance.webp', thumb: '/aircraft/ana/thumb/ana-b787-9-star-alliance.webp' },
    { id: 'ana-777f',             airline: 'ANA',            type: '777F',      livery: 'Cargo',              src: '/aircraft/ana/launch/ana-b777f.webp', thumb: '/aircraft/ana/thumb/ana-b777f.webp' },
    { id: 'ana-777f-bluejay',     airline: 'ANA',            type: '777F',      livery: 'Cargo Blue Jay',     src: '/aircraft/ana/launch/ana-b777f-blue-jay.webp', thumb: '/aircraft/ana/thumb/ana-b777f-blue-jay.webp' },
    { id: 'ana-767f',             airline: 'ANA',            type: '767-300F',  livery: 'Cargo',              src: '/aircraft/ana/launch/ana-b767-381f.webp', thumb: '/aircraft/ana/thumb/ana-b767-381f.webp' },
    // ✨ Special aircraft (special/ folder)
    { id: 'beluga-1', special: true, airline: 'Airbus', type: 'A300-600ST Beluga', maker: 'Airbus', livery: 'Beluga 1', src: '/aircraft/special/launch/airbus-beluga-1.webp', thumb: '/aircraft/special/thumb/airbus-beluga-1.webp' },
    { id: 'beluga-2', special: true, airline: 'Airbus', type: 'A300-600ST Beluga', maker: 'Airbus', livery: 'Beluga 2', src: '/aircraft/special/launch/airbus-beluga-2.webp', thumb: '/aircraft/special/thumb/airbus-beluga-2.webp' },
    { id: 'beluga-3', special: true, airline: 'Airbus', type: 'A300-600ST Beluga', maker: 'Airbus', livery: 'Think Mobility', src: '/aircraft/special/launch/airbus-beluga-3.webp', thumb: '/aircraft/special/thumb/airbus-beluga-3.webp' },
    { id: 'beluga-4', special: true, airline: 'Airbus', type: 'A300-600ST Beluga', maker: 'Airbus', livery: 'Beluga 4', src: '/aircraft/special/launch/airbus-beluga-4.webp', thumb: '/aircraft/special/thumb/airbus-beluga-4.webp' },
    { id: 'beluga-4-super', special: true, airline: 'Airbus', type: 'A300-600ST Beluga', maker: 'Airbus', livery: 'Super Transporter', src: '/aircraft/special/launch/airbus-beluga-4-super-transporter.webp', thumb: '/aircraft/special/thumb/airbus-beluga-4-super-transporter.webp' },
    { id: 'beluga-5', special: true, airline: 'Airbus', type: 'A300-600ST Beluga', maker: 'Airbus', livery: 'Beluga 5', src: '/aircraft/special/launch/airbus-beluga-5.webp', thumb: '/aircraft/special/thumb/airbus-beluga-5.webp' },
    { id: 'beluga-xl', special: true, airline: 'Airbus', type: 'A330-743L BelugaXL', maker: 'Airbus', src: '/aircraft/special/launch/airbus-belugaxl.webp', thumb: '/aircraft/special/thumb/airbus-belugaxl.webp' },
    { id: 'super-guppy', special: true, airline: 'Airbus', type: 'Super Guppy Turbine', maker: 'Aero Spacelines', family: 'Super Guppy', livery: 'Airbus Skylink', src: '/aircraft/special/launch/airbus-super-guppy.webp', thumb: '/aircraft/special/thumb/airbus-super-guppy.webp' },
    { id: 'an-124', special: true, airline: 'Antonov Airlines', type: 'An-124-100 Ruslan', maker: 'Antonov', family: 'Antonov An-124', src: '/aircraft/special/launch/antonov-an124.webp', thumb: '/aircraft/special/thumb/antonov-an124.webp' },
    { id: 'an-225', special: true, airline: 'Antonov Airlines', type: 'An-225 Mriya', maker: 'Antonov', family: 'Antonov An-225', src: '/aircraft/special/launch/antonov-an225.webp', thumb: '/aircraft/special/thumb/antonov-an225.webp' },
    { id: 'boeing-dreamlifter', special: true, airline: 'Boeing', type: '747-400LCF Dreamlifter', maker: 'Boeing', src: '/aircraft/special/launch/boeing-b747-lcf-dreamlifter.webp', thumb: '/aircraft/special/thumb/boeing-b747-lcf-dreamlifter.webp' },
    { id: 'usaf-vc25b', special: true, airline: 'U.S. Air Force', type: 'VC-25B', maker: 'Boeing', family: 'Boeing 747', livery: 'Air Force One', src: '/aircraft/special/launch/boeing-vc25b.webp', thumb: '/aircraft/special/thumb/boeing-vc25b.webp' },
    { id: 'usaf-e4b', special: true, airline: 'U.S. Air Force', type: 'E-4B Nightwatch', maker: 'Boeing', family: 'Boeing 747', src: '/aircraft/special/launch/boeing-e4b.webp', thumb: '/aircraft/special/thumb/boeing-e4b.webp' },
    { id: 'usaf-e3', special: true, airline: 'U.S. Air Force', type: 'E-3 Sentry', maker: 'Boeing', family: 'Boeing 707', src: '/aircraft/special/launch/boeing-e-3-sentry.webp', thumb: '/aircraft/special/thumb/boeing-e-3-sentry.webp' },
    { id: 'jasdf-e767', special: true, airline: 'Japan Air Self-Defense Force', type: 'E-767', maker: 'Boeing', family: 'Boeing 767', livery: '40th Anniversary', src: '/aircraft/special/launch/boeing-e767-40th-anniversary.webp', thumb: '/aircraft/special/thumb/boeing-e767-40th-anniversary.webp' },
    { id: 'usaf-c5', special: true, airline: 'U.S. Air Force', type: 'C-5 Galaxy', maker: 'Lockheed', family: 'Lockheed C-5', src: '/aircraft/special/launch/lockheed-c5-galaxy.webp', thumb: '/aircraft/special/thumb/lockheed-c5-galaxy.webp' },
    { id: 'caf-b29-fifi', special: true, airline: 'Commemorative Air Force', type: 'B-29 Superfortress', maker: 'Boeing', family: 'Boeing B-29', livery: 'FIFI', src: '/aircraft/special/launch/boeing-b29-fifi.webp', thumb: '/aircraft/special/thumb/boeing-b29-fifi.webp' },
    { id: 'aai-l1011', special: true, airline: 'Air Atlanta Icelandic', type: 'L-1011-100 TriStar', maker: 'Lockheed', family: 'Lockheed L-1011', src: '/aircraft/special/launch/lockheed-l1011-100.webp', thumb: '/aircraft/special/thumb/lockheed-l1011-100.webp' },
    { id: 'dlh-ju52', special: true, airline: 'Lufthansa', type: 'Ju 52/3m', maker: 'Junkers', family: 'Junkers Ju 52', livery: 'Berlin-Tempelhof', src: '/aircraft/special/launch/lufthansa-junkers-ju52.webp', thumb: '/aircraft/special/thumb/lufthansa-junkers-ju52.webp' },
    { id: 'dlh-787-100', special: true, airline: 'Lufthansa', type: '787-9', livery: '100 Years', src: '/aircraft/special/launch/lufthansa-b787-9-100-years.webp', thumb: '/aircraft/special/thumb/lufthansa-b787-9-100-years.webp' },
    { id: 'eva-da40', special: true, airline: 'EVA Air', type: 'DA40', maker: 'Diamond', family: 'Diamond DA40', livery: 'Flight Training Academy', src: '/aircraft/special/launch/eva-da40.webp', thumb: '/aircraft/special/thumb/eva-da40.webp' },
];

// What users get until they choose in Settings: shuffle every aircraft of this airline.
// (mode: 'one' = the first aircraft above; 'rotate' = shuffle shuffleAirline's aircraft; 'all' = any aircraft)
window.LAUNCH_DEFAULTS = { mode: 'rotate', shuffleAirline: 'EVA Air' };
