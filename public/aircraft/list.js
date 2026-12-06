// METAR GO — startup aircraft list (Settings → Visuals → Startup Aircraft).
// Everything for startup aircraft lives in this folder: the PNG images, this list, and README.md (how to add one).
//
// One line per aircraft:
//   id   = short unique name: lowercase letters, digits, dashes (e.g. 'eva-a321'). Saved on users' devices,
//          so don't rename an id once it is live (users who picked it would fall back to the first aircraft).
//   name = what users see under the picture.
//   src  = the image path: '/aircraft/<file name>.png' (file names are case-sensitive).
// The FIRST entry is the default. Keep a comma between entries.
window.LAUNCH_AIRCRAFT = [
    { id: 'eva-787', name: 'EVA Air 787-9', src: '/plane.png' },
    // { id: 'example-a321', name: 'Example Air A321', src: '/aircraft/example-a321.png' },
];
