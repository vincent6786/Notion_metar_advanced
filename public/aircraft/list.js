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
];

// What users get until they choose in Settings: shuffle every aircraft of this airline.
// (mode: 'one' = the first aircraft above; 'rotate' = shuffle shuffleAirline's aircraft; 'all' = any aircraft)
window.LAUNCH_DEFAULTS = { mode: 'rotate', shuffleAirline: 'EVA Air' };
