# Startup aircraft

This folder holds the aircraft users can pick in **Settings → Visuals → Startup Aircraft**. That aircraft is the one that takes off on the launch screen.

## Image requirements

- PNG with a **transparent background**
- **Side view, nose pointing right**, the whole aircraft in frame with little empty space around it
- About **1024 × 340 px** (the same shape as `/plane.png`)
- Under about **250 KB** (every user downloads the one they pick)
- File name: lowercase letters, digits and dashes, for example `eva-a321.png`

## Add an aircraft (GitHub website)

1. Open this folder (`public/aircraft/`) on the branch you work on.
2. Click **Add file → Upload files** and upload the PNG.
3. Open `list.js`, click the pencil (edit), and add one line inside the list:
   ```js
   { id: 'eva-a321', name: 'EVA Air A321', src: '/aircraft/eva-a321.png' },
   ```
4. Commit. Users see the new aircraft after the next app update. Bump the version as usual so phones reload the files.

"Random each launch" appears automatically once the list has 2 or more aircraft. If an image is missing or a file name is mistyped, the app falls back to the default aircraft (the first one in the list).

## Remove an aircraft

Delete its line in `list.js` (you can also delete the PNG). Users who had picked it automatically get the default aircraft instead.
