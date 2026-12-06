// METAR GO — startup aircraft list (Settings → Visuals → Startup Aircraft).
// Everything for startup aircraft lives in this folder (see README.md):
//   <name>.png         the original you uploaded (kept as the source; the app never downloads it)
//   launch/<name>.webp 640 px launch-screen image (~15–20 KB)
//   thumb/<name>.webp  320 px picture for the Settings picker (~5 KB)
//
// One line per aircraft:
//   id      short unique name saved on users' devices: don't rename it once live
//   airline groups the picker (airline chips + headings)
//   type    aircraft type shown on the card
//   livery  optional special-livery name
//   src     launch image;  thumb = picker image (optional: falls back to src)
// The FIRST entry is the fallback aircraft (missing image, unknown id). Keep a comma between entries.
window.LAUNCH_AIRCRAFT = [
    { id: 'eva-787',              airline: 'EVA Air', type: '787-9',     src: '/aircraft/launch/eva-b787-9.webp',                  thumb: '/aircraft/thumb/eva-b787-9.webp' },
    { id: 'eva-787-10',           airline: 'EVA Air', type: '787-10',    src: '/aircraft/launch/eva-b787-10.webp',                 thumb: '/aircraft/thumb/eva-b787-10.webp' },
    { id: 'eva-777',              airline: 'EVA Air', type: '777-300ER', src: '/aircraft/launch/eva-b777-300er.webp',              thumb: '/aircraft/thumb/eva-b777-300er.webp' },
    { id: 'eva-a333',             airline: 'EVA Air', type: 'A330-300',  src: '/aircraft/launch/eva-a333.webp',                    thumb: '/aircraft/thumb/eva-a333.webp' },
    { id: 'eva-a321',             airline: 'EVA Air', type: 'A321',      src: '/aircraft/launch/eva-a321.webp',                    thumb: '/aircraft/thumb/eva-a321.webp' },
    { id: 'eva-777f',             airline: 'EVA Air', type: '777F',      livery: 'Cargo',              src: '/aircraft/launch/eva-b777f.webp',                 thumb: '/aircraft/thumb/eva-b777f.webp' },
    { id: 'eva-777-besties',      airline: 'EVA Air', type: '777-300ER', livery: 'Besties Jet',        src: '/aircraft/launch/eva-b777-besties-jet.webp',      thumb: '/aircraft/thumb/eva-b777-besties-jet.webp' },
    { id: 'eva-777-lolly',        airline: 'EVA Air', type: '777-300ER', livery: 'Lolly Jet',          src: '/aircraft/launch/eva-b777-lolly-jet.webp',        thumb: '/aircraft/thumb/eva-b777-lolly-jet.webp' },
    { id: 'eva-a333-celebration', airline: 'EVA Air', type: 'A330-300',  livery: 'Celebration Flight', src: '/aircraft/launch/eva-a333-celebration-flight.webp', thumb: '/aircraft/thumb/eva-a333-celebration-flight.webp' },
    { id: 'eva-a333-joyful',      airline: 'EVA Air', type: 'A330-300',  livery: 'Joyful Dream',       src: '/aircraft/launch/eva-a333-joyful-dream.webp',     thumb: '/aircraft/thumb/eva-a333-joyful-dream.webp' },
    { id: 'eva-a321-pinky',       airline: 'EVA Air', type: 'A321',      livery: 'Pinky Jet',          src: '/aircraft/launch/eva-a321-pinky-jet.webp',        thumb: '/aircraft/thumb/eva-a321-pinky-jet.webp' },
    { id: 'eva-787-star',         airline: 'EVA Air', type: '787-9',     livery: 'Star Alliance',      src: '/aircraft/launch/eva-b787-star-alliance.webp',    thumb: '/aircraft/thumb/eva-b787-star-alliance.webp' },
];

// What users get until they choose in Settings: shuffle every aircraft of this airline.
// (mode: 'one' = the first aircraft above; 'rotate' = shuffle shuffleAirline's aircraft; 'all' = any aircraft)
window.LAUNCH_DEFAULTS = { mode: 'rotate', shuffleAirline: 'EVA Air' };
