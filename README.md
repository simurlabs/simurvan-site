# simurvan-site

The website of [Simurvan](https://github.com/simurlabs/os), the keyboard-first
Linux desktop that never breaks: <https://simurlabs.github.io/simurvan-site/>.

One static page in English and Persian (full right-to-left), drawn from the
OS's own language: the Sunset theme, the Simurgh, square corners, 1 px
hairlines, saffron focus. It tells Simurvan in eight chapters under a fixed
bar that works like the OS's own bar (a cell per chapter, a clock, the theme,
the language and the download):

1. Try it: a picture of the desktop that opens the browser demo, full screen
   or inside the page.
2. It never breaks: a simulated update that is kept, or fails and is undone,
   step by step as in the OS's `docs/ROLLBACK.md`.
3. One file: an annotated `system.toml`.
4. Themes: the Themes room, a live desktop that wears each of the ten themes,
   their thirteen colours, and a button that dresses the whole page in one.
5. The details: every panel and its key.
6. Download, with the SHA-256 and the signature check.
7. Roadmap.
8. Contribute.

## How it is built

No build step. Plain HTML, CSS and classic scripts, served as they are.

```
index.html                the page (English text lives here)
404.html                  the page GitHub Pages shows for a missing address
release.json              the current release: the one file to edit per release
assets/css/tokens.css     the theme layer: every colour, size, curve and duration
assets/css/site.css       the page's layout, mobile first, reading only tokens
assets/css/demo.css       the demo's layout (loaded only when the demo opens)
assets/js/data.js         themes and menu actions, generated from simurlabs/os
assets/js/i18n.js         the Persian words, and the words the scripts write
assets/js/app.js          everything on the page that moves; loads the demo
assets/js/demo/demo.js    the desktop demo (loaded only when it is opened)
assets/js/demo/os-data.js what the demo draws from, generated from simurlabs/os
assets/img/wall/          the wallpapers as AVIF and WebP at 480, 960, 1600, 2560 px
assets/img/simurgh/       the Simurgh and the 16 bands of its light trace
assets/keys/release.asc   Simurvan's release key (public half), for gpg
assets/fonts/             Inter, JetBrains Mono and Vazirmatn (woff2, OFL)
tools/sync_os_data.py     copies themes, actions, icons and keys from the OS
.github/workflows/        publishes to GitHub Pages on every push to main
```

Classic scripts rather than modules, so the page also works opened straight
from disk (`file://`), which the design checks below rely on. Every link is
relative, so the site works under `/simurvan-site/` and at the root alike;
only `404.html` names the base path, since it is served at any depth.

## The desktop demo

`assets/css/demo.css`, `assets/js/demo/os-data.js` and
`assets/js/demo/demo.js` load only when a Try button is pressed (or warm up
when the pointer reaches one), so the page itself does not carry them. The
demo is Simurvan's desktop rebuilt for the browser from the OS's own source:
the boot screen and the login, dwindle tiling on nine workspaces with the
OS's gaps, border and curves, the bar and its panels, the Simurvan menu with
live search, the keys panel, bar mode, the Themes room, the lock screen,
notifications, a terminal with the OS's prompt and the `simurvan` command
(`doctor`, `update`, `rollback`, `theme`, `config`, `status`), Neovim's look
and Files.

- Full screen, Chrome and Edge lock the keyboard (`navigator.keyboard.lock`),
  so SUPER is the real SUPER key. Anywhere else Alt stands in for it, and the
  demo says so. Esc held leaves full screen.
- The demo is the OS, and the OS is English: the demo is always English and
  left to right (`lang="en" dir="ltr"` on its root), whatever language the
  page is in. The desktop pictures on the page (the Try picture, the Themes
  room's preview, the update's terminal) are English for the same reason.
- Every key in the OS's `docs/KEYBINDINGS.md` is in the keys panel. The few
  the demo does not do are greyed there and show a "not in this demo"
  notification when pressed; keys the OS itself has not built yet say
  "planned".
- Nothing in it touches the visitor's computer: the files, networks and
  devices are samples, and `simurvan doctor` prints the checks' own words.

## Run it locally

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000/>. Opened from disk the page works too,
except the download button, which needs `release.json` over HTTP.

## A new release

Edit `release.json` and nothing else:

| Key | What to put |
|---|---|
| `version` | the tag, e.g. `v0.1.0-alpha.2` |
| `date` | the release date, `YYYY-MM-DD` |
| `iso` | the ISO's own file name, e.g. `simurvan-2027.01.10-x86_64.iso` |
| `size_bytes` | its size in bytes (`stat -c %s`) |
| `sha256` | its SHA-256, 64 hex digits |
| `archive_item` | `simurvan-` and the version without the `v` (ADR 0174) |
| `github_release` | the release page on GitHub |
| `github_iso` | the ISO's address on the GitHub release (the fallback) |
| `sig`, `sha256_url` | the `.sig` and `.sha256` on the GitHub release |
| `release_key_primary`, `release_subkey` | the release key's fingerprints |

The Download buttons link straight to the file, so the browser saves it
without opening another page. When the page loads it asks
`https://archive.org/metadata/<archive_item>`; if that item lists the ISO,
the buttons point to `https://archive.org/download/<archive_item>/<iso>`
(archive.org answers with a redirect to a mirror and the browser saves the
file). Until then they point to `github_iso`. Releases from alpha 2 on are
uploaded to archive.org by the OS's ISO workflow, so for them only the keys
above change.

The `Pages` workflow checks `release.json` before it publishes (every key
present, the version's shape, `archive_item` matching it, a 64-digit SHA-256,
the three GitHub addresses ending in the ISO's name). When the release key
changes, replace `assets/keys/release.asc` with
`packaging/simurvan-keyring/release.asc` from the OS repository.

## Data from the OS repository

The themes, the menu's actions, the shell's line icons, the menu's tabs, the
Themes room's accents, Neovim's start screen and the key tables all come from
the OS repository. After one of them changes there:

```sh
python3 tools/sync_os_data.py ../os
```

It rewrites `assets/js/data.js`, `assets/js/demo/os-data.js`, the icon
sprite in `index.html` (between its `BEGIN SPRITE` and `END SPRITE` markers)
and the theme blocks of `assets/css/tokens.css` (between `BEGIN THEMES` and
`END THEMES`). Run on an unchanged checkout it changes nothing. A new theme
with a wallpaper also needs its pictures in `assets/img/wall/`
(`<name>-480/960/1600/2560` in `.avif` and `.webp`) and its Persian
description in `assets/js/i18n.js` (`themes_fa`).

## Rules this site keeps

- No emoji and no em or en dash anywhere: copy, code or commits.
- Every value comes from `tokens.css`, chosen by what it means (the
  destructive button uses the danger role, not a red).
- Every interactive element has its default, hover, focus, pressed, disabled
  and, where it applies, loading, error and selected states.
- Mobile is the base; wider screens are added with `min-width`. Nothing
  overflows from 280 px up.
- WCAG AA contrast in every state, in all ten themes.
- `prefers-reduced-motion` is honoured: nothing moves, nothing is lost.
- Only facts from the OS repository: no number here that the repository does
  not state.
- No other operating system or distribution is named, as in the OS repository
  (Arch Linux is the package base). The runner label in the workflow is the
  one identifier the OS repository allows for the same reason.

The design checks come from the ux-ui-agent-skills kit
(`check_no_emoji.py`, `verify_states.mjs`, `verify_responsive.mjs`,
`verify_keyboard.mjs`, `verify_rtl.mjs`, `verify_reduced_motion.mjs`,
`verify_target_size.mjs`, `axe_audit.mjs`, `slop_tells.mjs`,
`taste_audit.mjs`, `lint_hardcodes.py`). The render gates take a file, so
the demo is checked through a copy of `index.html` that opens it on load.

## Licences

- The site's code and text: GPL-3.0, the same as Simurvan (`LICENSE`).
- The Simurgh logo and everything drawn from it (the marks, the favicon, the
  light-trace bands): Saman Shirdel's own artwork, all rights reserved, used
  here as part of Simurvan under the terms in the OS repository's
  `docs/assets/simurgh/LICENSE`. "Simurvan" and the Simurgh logo are
  trademarks of Saman Shirdel.
- The wallpapers: from the OS repository's `wallpapers/`, re-encoded.
- Fonts: Inter, JetBrains Mono and Vazirmatn under the SIL Open Font
  Licence 1.1 (`assets/fonts/LICENSE-*.txt`).
- Icons: Lucide (ISC) and the GitHub mark (MIT), inline in `index.html`.
