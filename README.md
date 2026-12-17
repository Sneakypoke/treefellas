# TreeFellas: clickable preview for Albie's review

This repository holds a clickable preview (a mockup) of Albie's website. It is for his review only. It is not indexed by search engines, the Call and WhatsApp buttons only show a demo note, and nothing you type on the quote form is sent anywhere. The real site is built after Albie has chosen his name, look, logo, service areas and photo route.

Live link: https://sneakypoke.github.io/treefellas/

Add `?clean=1` to the link to hide the demo controls while showing it, and `?clean=0` to bring them back.

## Preview locally

Either open `index.html` straight from disk in a browser, or serve the folder:

```
python3 -m http.server 8080
```

then open `http://localhost:8080/`.

## Edit between review rounds

There is no build step. Edit a file, save, refresh the page.

| Want to change | Edit this file | Where |
|----------------|----------------|-------|
| Business name options, phone number, areas, service titles and blurbs, all page copy, section order | `js/content.js` | One plain `window.SITE = { ... }` object. Strings only, no logic |
| Colours, fonts, radii, per-look styling | `css/looks.css` | Two blocks: `html[data-look="a"] { ... }` and `html[data-look="b"] { ... }` |
| Layout, spacing, components | `css/base.css` | Uses the colour and spacing tokens only |
| Photos | `assets/img/` | Replace a file and keep the file name, then add or update its line in `CREDITS.txt` |

Rules of thumb:

- The HTML files hold structure only. Every visible word comes from `js/content.js`.
- Do not use the long dash character anywhere. Use commas, colons or full stops. `node tools/check-site.mjs` fails if one slips in.
- Tokens in the copy are filled in automatically: `{name}`, `{phone}`, `{phoneIntl}` (and on the confirmation page `{firstName}`, `{number}`, `{suburb}`, `{services}`, `{description}`, `{n}`).

## Demo options

Add these to any page address (for example `index.html?look=b&name=1`):

| Option | Values | Effect |
|--------|--------|--------|
| `?look` | `a` or `b` | Look A (sign black) or Look B (fresh green) |
| `?name` | `0`, `1` or `2` | Which name from `SITE.names` is shown |
| `?route` | `1` or `2` | Photo route 1 (prefilled WhatsApp) or route 2 (upload plus link) |
| `?clean` | `1` or `0` | `1` hides every demo control, `0` shows them again |

`sent.html?step=whatsapp` and `sent.html?step=done` open the two confirmation screens directly. The sliders button opens the demo panel, which also has "Reset demo" to return to Look A, the first name and route 1.

## Checks to run before publishing

```
node tools/check-site.mjs
node tools/sweep.mjs "file://$PWD/"
node --test tests/*.test.mjs
```

- `check-site` is the publishing gate: no long dashes, no real contact links, noindex everywhere, every binding and file reference resolves, nothing private in the published set.
- `sweep` opens every page in both looks at 320, 360, 390, 768 and 1280 pixel widths and checks for sideways scrolling, page errors, raw `{` tokens, tap targets under 48 pixels and broken images. It needs Google Chrome and Node 22 or newer.
- `node --test` runs the quote form rules.

After publishing, run the sweep against the live link too: `node tools/sweep.mjs https://sneakypoke.github.io/treefellas/`.

## Offline copy for WhatsApp

What it is:

- One HTML file with every page, photo and font inside it.
- It opens with no internet and nothing to install.
- It is a snapshot of the committed site, so rebuild it after every change.

Build:

```
node tools/build-offline.mjs
```

- Writes `.dumps/offline/TreeFellas-preview.html` and prints its size. The size must stay under 3 MB.
- The `.dumps` folder is ignored by git, so the file is never committed or published.
- `--out PATH` writes it somewhere outside the repo instead (a path inside the repo must sit under `.dumps/`).

Check:

```
node tools/check-offline.mjs
```

- Needs Google Chrome and Node 22 or newer.
- Opens the file at phone and laptop widths and runs the quote form through to the WhatsApp preview.
- Also checks the file with browser storage blocked and with JavaScript switched off.
- It is only for the offline file. `check-site` stays the publishing gate.

Send:

- `open .dumps/offline` shows the file in Finder.
- Drag it into a WhatsApp Desktop chat, or AirDrop it to the phone and share it from Files as a document.

What the receiver sees:

- Android: open the document with Chrome and everything works. Pages switch inside the one file, and the address ends in `#!quote` and so on.
- iPhone: WhatsApp shows a preview of the home page with its photos, but the buttons do nothing. The note at the top says to open the file in Chrome or Safari, or to use the live link, which stays the full experience.
- The wording of that note lives in `NO_JS_NOTE` in `tools/build-offline.mjs`.

## Publishing a change

The site is published by GitHub Pages from the phase branch `gsd/phase-01-clickable-mockup-and-albie-review`.

```
node tools/check-site.mjs          # must print "check-site: OK"
git add <the files you changed>    # by name, never everything at once
git commit -m "..."
git push origin gsd/phase-01-clickable-mockup-and-albie-review
gh api repos/Sneakypoke/treefellas/pages/builds/latest --jq .status    # wait for "built", about a minute
```

## Credits

Stock photos and fonts are listed in `CREDITS.txt`. The photos are placeholders until Albie's own job photos arrive.
