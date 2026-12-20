# simurvan-site

The website of [Simurvan](https://github.com/simurlabs/os), the keyboard-first
Linux desktop that never breaks: <https://simurlabs.github.io/simurvan-site/>.

One static page in English and Persian (full right-to-left), drawn from the
OS's own language: the Sunset theme, the Simurgh, square corners, 1 px
hairlines, saffron focus. It has a working recreation of the desktop (the bar,
the Simurvan menu with live search, the Wi-Fi, Sound and Display panels, the
on-screen level, the Themes room, the lock screen), a Themes room that recolours
the whole site with any of the ten themes, a simulated update that fails and is
rolled back, an annotated `system.toml`, the download with its checks, and the
roadmap.

## How it is built

No build step. Plain HTML, CSS and classic scripts, served as they are.

```
index.html              the page (English text lives here)
404.html                the page GitHub Pages shows for a missing address
release.json            the current release: the one file to edit per release
assets/css/tokens.css   the theme layer: every colour, size, curve and duration
assets/css/site.css     the layout, mobile first, reading only tokens
assets/js/data.js       themes and menu actions, generated from simurlabs/os
assets/js/i18n.js       the Persian words, and the words the scripts write
assets/js/app.js        everything that moves
assets/img/wall/        the wallpapers as AVIF and WebP at 480, 960, 1600, 2560 px
assets/img/simurgh/     the Simurgh and the 16 bands of its light trace
assets/keys/release.asc Simurvan's release key (public half), for gpg
assets/fonts/           Inter, JetBrains Mono and Vazirmatn (woff2, OFL)
tools/sync_os_data.py   copies themes and actions from a checkout of the OS
.github/workflows/      publishes to GitHub Pages on every push to main
```

Classic scripts rather than modules, so the page also works opened straight
from disk (`file://`), which the design checks below rely on. Every link is
relative, so the site works under `/simurvan-site/` and at the root alike;
only `404.html` names the base path, since it is served at any depth.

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

## Themes and menu actions

The ten themes and the Simurvan menu's actions come from the OS repository.
After a theme or an action changes there:

```sh
python3 tools/sync_os_data.py ../os
```

It rewrites `assets/js/data.js` and the theme blocks of
`assets/css/tokens.css`. A new theme with a wallpaper also needs its pictures
in `assets/img/wall/` (`<name>-480/960/1600/2560` in `.avif` and `.webp`) and
its Persian description in `assets/js/i18n.js` (`themes_fa`).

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
`axe_audit.mjs`, `slop_tells.mjs`, `taste_audit.mjs`, `lint_hardcodes.py`).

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
