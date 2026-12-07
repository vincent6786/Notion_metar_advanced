# Special aircraft

Upload special aircraft here: special liveries and one-off aircraft from any airline, carrier or air force (for example a military transport or an airline's anniversary jet).

- Upload the PNG into this folder (on the dev branch `claude/great-wozniak-bfvrgm`): transparent background, side view, nose pointing right, 1024 px wide or more.
- File name in lowercase with dashes, starting with the operator, for example `rocaf-c130h.png` or `jal-a350-arashi.png`.
- Then ask Claude to add them. Claude makes `launch/` and `thumb/` WebP files in this folder and adds the lines to `../list.js` with `special: true`.

In the app they appear in their own **Special** group (marked ✨). See [../README.md](../README.md) for the full guide.
