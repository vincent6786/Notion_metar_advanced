# Startup aircraft

This folder holds the aircraft users can pick in **Settings → Visuals → Startup Aircraft**. They can choose:

- **One:** the same aircraft on every launch.
- **Shuffle picks:** a random one of the aircraft they ticked.
- **Favorites:** a random one of the aircraft they starred (☆). Favorites are shared with the runway scene.
- **Surprise me:** any aircraft at random.

The picker groups aircraft by airline, by type or by maker (the user chooses), with chips to filter. The type group comes from `type`: `A350-900` goes under Airbus A350 and `777-300ER` under Boeing 777. For anything else the first word is used (`E190-E2` → E190). To choose the group yourself, add `family`, for example `family: 'De Havilland Dash 8'`.

The maker (manufacturer) group comes from `maker`, for example `maker: 'Lockheed'`. Without it, `A…` types go under Airbus and `7x7` types under Boeing; anything else goes under Other.

### Special aircraft

For special liveries and one-off aircraft from any airline, carrier or air force, add `special: true`. They get their own **Special** group (after the airlines) when grouping by airline, with a ✨ on the card, and still sit with their type when grouping by type. Put the operator in `airline` and the type in `type` as usual. Special aircraft are never in the default shuffle, even when their airline is (EVA Air's DA40 trainer, for example). Military types like `F-16V` or `C-130H` are grouped as F-16 and C-130.

```js
{ id: 'rocaf-c130', airline: 'Republic of China Air Force', type: 'C-130H', livery: 'Hercules', special: true,
  src: '/aircraft/special/launch/rocaf-c130.webp', thumb: '/aircraft/special/thumb/rocaf-c130.webp' },
```

Special aircraft are not in the default EVA Air shuffle; users pick or star them.

## Folders

One folder per airline, plus one for special aircraft:

```
aircraft/
  list.js            the list of every aircraft (the app reads only this)
  eva-air/           EVA Air
  china-airlines/    China Airlines
  starlux/           STARLUX
  special/           special aircraft from any airline, carrier or air force
```

Inside each folder:

| File | What it is | Downloaded by users? |
|---|---|---|
| `<name>.png` | The original you uploaded. It is kept as the source. | No |
| `launch/<name>.webp` | The launch-screen image, 640 × 213 px, about 15–20 KB. | Once per aircraft, in the background before it is first shown |
| `thumb/<name>.webp` | The picture in the Settings picker, 320 × 107 px, about 5 KB. | Only when the user opens the Startup Aircraft section |

`list.js` has one line per aircraft: id, airline, type, livery and image paths such as `/aircraft/eva-air/launch/eva-a321.webp`. A new airline gets a new folder (lowercase with dashes, for example `japan-airlines/`).

The plane on the launch screen is only 200 px wide, so the 640 px WebP stays sharp even on a 3× phone screen.

## Add or delete from the admin console (5.30.0)

In `admin.html` → **✈️ Aircraft** → *Add or delete aircraft*:

1. Choose the PNG (transparent background, side view, 1024 px wide or more). The page trims the empty edges and makes the `launch/` and `thumb/` WebP files itself; tick **Flip** if the nose points left. Use Chrome, Edge or Firefox on a computer (the page needs a browser that can make WebP images).
2. Fill in airline, type and livery (optional). Folder, file name and id are suggested; the id is saved on users' devices, so choose it once.
3. **Add to the app** saves the PNG, both WebP files and the new `list.js` line to GitHub in one commit on `main`. Vercel deploys it in about 1–2 minutes.

To delete, tick *Show 🗑 delete buttons* and tap 🗑 on the aircraft: its line in `list.js` and its three files are deleted on GitHub in one commit. To keep an aircraft but stop showing it, tap it to hide it instead.

**Set-up (once):** create a fine-grained GitHub token for this repository only with **Contents: Read and write**, add it in Vercel → Settings → Environment Variables as `AIRCRAFT_GITHUB_TOKEN`, and redeploy. Optional: `AIRCRAFT_GITHUB_BRANCH` (default `main`) and `AIRCRAFT_GITHUB_REPO` (default `vincent6786/Notion_metar_advanced`). The server only writes inside `public/aircraft/`, and only with the admin password.

**Renewal reminder (5.31.0):** the token expires (for example every 90 days). The admin console reads the expiry date GitHub reports and shows a banner from 14 days before ("Remind me tomorrow" snoozes it for a day), in red from 3 days before, once expired, or when GitHub rejects the token. If GitHub reports no date, type it in under ✈️ Aircraft → *Token expiry date*. To renew: regenerate the token on GitHub, paste the new value into `AIRCRAFT_GITHUB_TOKEN` in Vercel, and redeploy.

Commits made this way land on `main` directly, so the next release from the dev branch merges `main` first.

## Add an aircraft by hand

1. On GitHub, switch to the dev branch (`claude/great-wozniak-bfvrgm`). Open the airline's folder (or `special/`, or type a new folder name in the upload path for a new airline) and upload the PNG with **Add file → Upload files**.
   - Transparent background.
   - Side view, **nose pointing right**.
   - Any size of 1024 px wide or more. It gets resized.
   - File name in lowercase with dashes, starting with the airline. For example `eva-a321.png` or `cal-a350-900.png`.
2. Ask Claude to add the uploaded aircraft. Claude trims each image, makes the `launch/` and `thumb/` WebP files in that folder, adds the lines to `list.js`, checks the result and merges.

To do it by hand instead, add a line to `list.js` with `src` pointing straight at your PNG:

```js
{ id: 'cal-a350', airline: 'China Airlines', type: 'A350-900', src: '/aircraft/china-airlines/cal-a350-900.png' },
```

That works, but every phone then downloads the full PNG, often 150–800 KB, instead of about 20 KB.

## Rules

- **Don't rename an `id` once it's live.** Users' choices and favorites are saved by id. An unknown id falls back to the first aircraft.
- The first entry in `list.js` is the default aircraft.
- If an image is missing or its file name is mistyped, the launch screen shows the default aircraft instead.
- The startup film First light (in testing) flies the same aircraft. The place of its green wingtip light is in the `TIPS` table in `public/startfilm.js`; an aircraft without an entry there flies without that light.

## Remove an aircraft

Delete its line in `list.js`. You can also delete its files. Anyone who had picked it gets the default aircraft, or the rest of their shuffle picks.
