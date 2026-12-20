#!/usr/bin/env python3
"""Write the site's data files from a checkout of simurlabs/os.

Usage: python3 tools/sync_os_data.py /path/to/os

Writes:
  assets/js/data.js         themes (colours, terminal colours, names) and the
                            menu's actions, for the main page
  assets/js/demo/os-data.js what the browser demo draws from: the shell's line
                            icons, the menu's tabs, the
                            Themes room's accents, the editor's start screen
                            and the key tables of docs/KEYBINDINGS.md
  assets/css/tokens.css     each theme's colours as CSS variables, between
                            its BEGIN/END THEMES markers

So the site's Themes room and the demo draw from the same files as the OS.
"""
import json
import pathlib
import re
import sys
import tomllib

GITHUB = '<symbol id="i-github" viewBox="0 0 16 16"><path fill="currentColor" stroke="none" d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656"/></symbol>'

ORDER = ["sunset", "soar", "calm", "sunrise", "lagoon", "valley", "dawn", "night", "porcelain", "lapis"]


def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def hexs(c):
    return "#" + "".join(f"{v:02X}" for v in c)


def mix(a, b, alpha):
    """render.rs mix(): a over b at alpha, rounded per channel."""
    a, b = rgb(a), rgb(b)
    return hexs(tuple(max(0, min(255, round(x * alpha + y * (1 - alpha)))) for x, y in zip(a, b)))


def lum(h):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = rgb(h)
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)


def contrast(a, b):
    x, y = lum(a), lum(b)
    return (max(x, y) + 0.05) / (min(x, y) + 0.05)


def plain(s):
    """The site writes no en or em dash: ranges get a hyphen, asides a comma."""
    s = re.sub(r"(\d)\s*\u2013\s*(\d)", r"\1-\2", s)
    s = s.replace(" \u2014 ", ", ").replace("\u2014", ", ").replace("\u2013", "-")
    return s


def derived(t):
    """What `simurvan theme render quickshell` and the nvim palette add."""
    c = t["colors"]
    dark = t["variant"] == "dark"
    a = t["terminal"]["ansi"]
    on_accent = c["surface"] if contrast(c["surface"], c["accent"]) >= contrast(c["base"], c["accent"]) else c["base"]
    soft = 0.22 if dark else 0.14
    return {
        "on_accent": on_accent,
        "turquoise_soft": mix(c["turquoise"], c["surface"], soft),
        "danger_soft": mix(c["danger"], c["surface"], soft),
        # nvim.rs palette()
        "nv_cursorline": mix(c["raised"], c["surface"], 0.6),
        "nv_func": a[4],
        "nv_keyword": a[5],
        "nv_module": a[14],
    }


def key_tables(md):
    """docs/KEYBINDINGS.md's chord tables: [{section, rows:[{chord, id, does}]}]."""
    out, section = [], None
    for line in md.splitlines():
        m = re.match(r"^## (.+)$", line)
        if m:
            section = {"title": m.group(1).strip(), "rows": []}
            out.append(section)
            continue
        if not section or not line.startswith("| `"):
            continue
        cells = [x.strip() for x in line.strip().strip("|").split("|")]
        if len(cells) < 3:
            continue
        chord = cells[0].strip("`")
        aid = cells[1].strip("`")
        does = re.sub(r"\s*\((?:ADR|audit)[^)]*\)", "", cells[2])
        does = re.sub(r";?\s*ADR \d+[^;)]*", "", does)
        does = does.replace("`", "").strip()
        # App and component names stay in the OS's docs; the site says what
        # the key does, the way the Keys panel does.
        does = re.sub(r"\s*\((?:foot|Nautilus|Chromium|Neovim in foot|hyprlock[^)]*)\)", "", does)
        short = re.split(r"[:;,(]", does, 1)[0].strip()
        short = short[:1].upper() + short[1:]
        out_row = {"chord": plain(chord), "id": aid, "does": plain(does), "short": plain(short), "planned": "(planned)" in does}
        section["rows"].append(out_row)
    return [s for s in out if s["rows"] and s["title"] in ("Core", "Projects", "Window management", "Tools", "System")]


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    os_root = pathlib.Path(sys.argv[1])
    site = pathlib.Path(__file__).resolve().parent.parent
    themes = []
    for name in ORDER:
        t = tomllib.loads((os_root / "themes" / f"{name}.toml").read_text())
        themes.append({
            "id": t["name"],
            "name": t["display_name"],
            "description": plain(t["description"]),
            "variant": t["variant"],
            "wallpaper": t.get("wallpaper", "").removesuffix(".jpg") or None,
            "colors": t["colors"],
            "ansi": t["terminal"]["ansi"],
            "derived": derived(t),
        })
    acts = json.loads((os_root / "system/usr/share/simurvan/actions.json").read_text())
    keep = []
    for a in acts["actions"]:
        k = {x: a[x] for x in ("id", "title", "group", "key", "icon", "words", "keys", "family") if x in a}
        if "key" in k:
            k["key"] = [plain(x) for x in k["key"]]
        keep.append(k)
    body = json.dumps({"themes": themes, "actions": keep, "groups": acts["groups"],
                       "key_groups": acts["key_groups"], "top_keys": acts["top_keys"]},
                      ensure_ascii=False, indent=1)
    out = site / "assets/js/data.js"
    out.write_text(
        "// Generated by tools/sync_os_data.py from simurlabs/os (themes/*.toml and\n"
        "// system/usr/share/simurvan/actions.json). Do not edit by hand.\n"
        f"window.SV_DATA = {body};\n"
    )
    print(f"wrote {out.relative_to(site)}: {len(themes)} themes, {len(keep)} actions")

    # The demo's own data, loaded only when the demo opens.
    shell = os_root / "shell"
    icons_js = (shell / "components/Icons.js").read_text()
    icons = dict(re.findall(r'^\s*"([a-z0-9-]+)":\s*"([^"]*)"', icons_js, re.M))
    menu_js = (shell / "services/MenuText.js").read_text()
    tabs = [{"id": m[0], "title": m[1], "icon": m[2], "groups": json.loads(m[3].replace("'", '"'))}
            for m in re.findall(r'\{ id: "(\w+)", title: "([^"]+)", icon: "([^"]+)", groups: (\[[^\]]*\]) \}', menu_js)]
    room = (shell / "launcher/ThemeRoom.qml").read_text()
    accents = [{"id": m[0], "title": m[1], "dark": m[2], "light": m[3]}
               for m in re.findall(r'id: "(\w+)",\s*title: "([^"]+)",\s*color: "([^"]*)",\s*light: "([^"]*)"', room)]
    start = (os_root / "system/usr/share/simurvan/nvim/lua/simurvan/start.lua").read_text()
    bird_block = re.search(r"M\.bird = \{(.*?)\n\}", start, re.S).group(1)
    bird = re.findall(r'^\s*"(.*)",$', bird_block, re.M)
    start_actions = [{"key": m[0], "title": m[1]} for m in re.findall(r'\{ "(\w)", "([^"]+)", function', start)]
    keys_md = (os_root / "docs/KEYBINDINGS.md").read_text()
    demo = {
        "icons": icons,
        "tabs": tabs,
        "accents": accents,
        "nvim_bird": bird,
        "nvim_start": start_actions,
        "key_tables": key_tables(keys_md),
        "gaps_in": 6, "gaps_out": 14,
    }
    # A few real files for the demo's terminal and editor to open.
    demo["files"] = {
        "code/simurvan/themes/sunset.toml": plain((os_root / "themes/sunset.toml").read_text()),
        "code/simurvan/themes/night.toml": plain((os_root / "themes/night.toml").read_text()),
        "code/simurvan/docs/THEMES.md": plain("\n".join((os_root / "docs/THEMES.md").read_text().splitlines()[:48]) + "\n"),
    }
    look = (os_root / "system/usr/share/simurvan/hypr/look.lua").read_text()
    gi = re.search(r"gaps_in = (\d+)", look)
    go = re.search(r"gaps_out = (\d+)", look)
    if gi and go:
        demo["gaps_in"], demo["gaps_out"] = int(gi.group(1)), int(go.group(1))
    bar = json.loads((shell / "settings/bar.json").read_text())
    panels = json.loads((shell / "settings/panels.json").read_text())
    demo["bar_height"] = bar.get("height", 34)
    demo["workspaces_min"] = bar.get("workspaces_min", 5)
    demo["panel_width"] = panels.get("width", 420)
    dpath = site / "assets/js/demo/os-data.js"
    dpath.parent.mkdir(parents=True, exist_ok=True)
    dpath.write_text(
        "// Generated by tools/sync_os_data.py from simurlabs/os (shell/components/Icons.js,\n"
        "// services/MenuText.js, launcher/ThemeRoom.qml, the editor's\n"
        "// start.lua, hypr/look.lua, shell/settings and docs/KEYBINDINGS.md). Do not edit by hand.\n"
        f"window.SV_OS = {json.dumps(demo, ensure_ascii=False)};\n"
    )
    print(f"wrote {dpath.relative_to(site)}: {len(icons)} icons, {len(tabs)} tabs, {len(accents)} accents, "
          f"{sum(len(s['rows']) for s in demo['key_tables'])} key rows")

    # The page's icon sprite: every #i-NAME the page and its script use,
    # drawn from the shell's own line icons (and the GitHub mark, kept as is).
    page = site / "index.html"
    html = page.read_text()
    used = set(re.findall(r"#i-([a-z0-9-]+)", html + (site / "assets/js/app.js").read_text()))
    syms = []
    for name in sorted(used):
        if name == "github":
            syms.append(GITHUB)
        elif name in icons:
            syms.append(f'<symbol id="i-{name}" viewBox="0 0 24 24"><path d="{icons[name]}"/></symbol>')
        else:
            sys.exit(f"index.html uses #i-{name}, which the shell's icons do not have")
    head, rest = html.split("<!-- BEGIN SPRITE (generated) -->", 1)
    _, tail = rest.split("<!-- END SPRITE -->", 1)
    page.write_text(head + "<!-- BEGIN SPRITE (generated) -->\n" + "\n".join(syms) + "\n<!-- END SPRITE -->" + tail)
    print(f"wrote index.html sprite: {len(syms)} icons")

    # The same colours as CSS variables, one block per theme, in tokens.css.
    blocks = []
    for t in themes:
        sel = ':root, [data-theme="sunset"]' if t["id"] == "sunset" else f'[data-theme="{t["id"]}"]'
        lines = [f"  --c-{k.replace('_', '-')}: {v};" for k, v in t["colors"].items()]
        lines += [f"  --c-{k.replace('_', '-')}: {v};" for k, v in t["derived"].items()]
        lines += [f"  --ansi-{i}: {v};" for i, v in enumerate(t["ansi"])]
        lines.append(f"  color-scheme: {t['variant']};")
        blocks.append(sel + " {\n" + "\n".join(lines) + "\n}")
    css = site / "assets/css/tokens.css"
    text = css.read_text()
    head, rest = text.split("/* BEGIN THEMES (generated) */", 1)
    _, tail = rest.split("/* END THEMES */", 1)
    css.write_text(head + "/* BEGIN THEMES (generated) */\n" + "\n".join(blocks) + "\n/* END THEMES */" + tail)
    print(f"wrote {css.relative_to(site)}: {len(blocks)} theme blocks")


if __name__ == "__main__":
    main()
