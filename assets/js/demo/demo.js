/* Simurvan, the browser demo. A recreation of the desktop drawn from the
   OS's own source (see assets/css/demo.css for the measures): the bar, the
   menu, the panels, dwindle tiling with Simurvan's gaps and motion, nine
   workspaces, the terminal with a small shell that speaks the simurvan CLI,
   the editor, the Themes room, notifications, the on-screen level, the
   lock screen and the login screen. Nothing here touches the computer it
   runs on. Loaded by app.js only when the demo is opened. */
(function () {
  "use strict";

  var OS = window.SV_OS || {};
  var DATA = window.SV_DATA || { themes: [], actions: [] };
  var ICONS = OS.icons || {};
  var reducedMQ = window.matchMedia("(prefers-reduced-motion: reduce)");

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function icon(name, cls) { return '<svg class="ic' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + (ICONS[name] || "") + '"/></svg>'; }
  var BIRD = '<svg viewBox="182 194.5 660 635" aria-hidden="true"><use href="#bird"/></svg>';
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function wallSrc(name, w, ext) { return new URL("assets/img/wall/" + name + "-" + w + "." + ext, document.baseURI).href; }
  function wallCss(name, w) { return name ? 'image-set(url("' + wallSrc(name, w, "avif") + '") type("image/avif"), url("' + wallSrc(name, w, "webp") + '") type("image/webp"))' : "none"; }

  var current = null;

  function open(opts) {
    if (current) current.close(true);
    var T = opts.t;
    var lang = opts.lang;
    var fa = lang === "fa";
    var host = opts.host;
    var themes = DATA.themes;
    var byId = {};
    themes.forEach(function (th) { byId[th.id] = th; });

    var root = el("div", "svd");
    root.setAttribute("data-theme", opts.theme);
    // The demo is the OS, which is English and left to right whatever the
    // page around it is in.
    root.setAttribute("lang", "en");
    root.setAttribute("dir", "ltr");
    root.setAttribute("role", "application");
    root.setAttribute("aria-roledescription", T("roledesc"));
    root.tabIndex = -1;
    host.appendChild(root);

    var motionless = reducedMQ.matches;
    if (motionless) root.classList.add("is-motionless");

    /* ---------------- State ---------------- */
    var S = {
      theme: opts.theme, ws: 1, lastWin: null, wins: {}, spaces: {}, nextId: 1,
      panel: null, panelKeys: false, menu: null, room: null, lock: null, boot: null, sleep: false,
      barMode: false, barSel: -1, switcher: false, barTop: false,
      dnd: false, night: false, awake: false, vol: 64, muted: false, bright: 64,
      wifi: true, wifiNet: 0, profile: 1, focusEnds: 0, notifs: [], unread: 0,
      locked: false, superWord: "Alt", battery: null
    };
    function space(n) { if (!S.spaces[n]) S.spaces[n] = { tree: null, focus: null, floats: [], full: null }; return S.spaces[n]; }

    /* ---------------- Layers ---------------- */
    var wall = el("div", "svd-wall");
    var rail = el("div", "svd-rail", "<i></i>");
    var wsHost = el("div", "svd-wss");
    var bar = el("div", "svd-bar");
    var layer = el("div", "svd-layer");
    var toasts = el("div", "svd-toasts");
    toasts.setAttribute("aria-live", "polite");
    var osd = el("div", "svd-osd", icon("volume") + "<b></b><span></span><i></i>");
    var night = el("div", "svd-night");
    var dim = el("div", "svd-dim");
    var chrome = el("div", "svd-chrome");
    var typer = el("input", "svd-in");
    typer.setAttribute("aria-label", T("typer"));
    typer.setAttribute("autocomplete", "off");
    typer.setAttribute("autocapitalize", "off");
    typer.setAttribute("spellcheck", "false");
    [wall, rail, wsHost, bar, layer, toasts, osd, night, dim, chrome, typer].forEach(function (x) { root.appendChild(x); });
    var live = el("p", "svd-in");
    live.setAttribute("aria-live", "polite");
    root.appendChild(live);
    function say(m) { live.textContent = ""; setTimeout(function () { live.textContent = m; }, 30); }

    function W() { return root.clientWidth; }
    function H() { return root.clientHeight; }
    function barH() { return 34; }
    var CHIP = 44;

    /* ---------------- Theme ---------------- */
    function paintWall() {
      var th = byId[S.theme];
      wall.style.setProperty("--wall", wallCss(th && th.wallpaper, W() > 1700 ? 2560 : W() > 1000 ? 1600 : 960));
    }
    function wear(id) {
      if (!byId[id]) return;
      root.setAttribute("data-theme", id);
      S.wear = id;
      var th = byId[id];
      wall.style.setProperty("--wall", wallCss(th.wallpaper, W() > 1700 ? 2560 : W() > 1000 ? 1600 : 960));
    }
    function keepTheme(id) {
      S.theme = id;
      wear(id);
      opts.applyTheme(id);
    }

    /* ---------------- Key caps ---------------- */
    function caps(keys, sm) {
      return '<span class="svd-chord' + (sm ? " is-sm" : "") + '" aria-label="' + esc(keys.join(" ")) + '">' + keys.map(function (k) {
        return '<span class="svd-cap">' + (k === "SUPER" ? icon("super") : esc(k === "CTRL" ? "Ctrl" : k === "SHIFT" ? "Shift" : k === "ALT" ? "Alt" : k)) + "</span>";
      }).join("") + "</span>";
    }

    /* ---------------- Dwindle tiling (hypr/look.lua: dwindle, gaps 6 and 14) ---------------- */
    var GI = OS.gaps_in || 6, GO = OS.gaps_out || 14;
    function area() {
      // The strip at the top holds the demo's own label (Browser demo, Leave),
      // so no window sits under it. The OS has no such strip.
      var top = (S.barTop ? barH() : 0) + CHIP;
      return { x: GO, y: top + GO, w: W() - 2 * GO, h: H() - barH() - CHIP - 2 * GO };
    }
    function leaves(node, out) {
      out = out || [];
      if (!node) return out;
      if (node.win) out.push(node);
      else { leaves(node.a, out); leaves(node.b, out); }
      return out;
    }
    function findLeaf(node, id, parent) {
      if (!node) return null;
      if (node.win === id) return { node: node, parent: parent };
      return findLeaf(node.a, id, node) || findLeaf(node.b, id, node);
    }
    function lay(node, r, out) {
      if (!node) return;
      node.rect = r;
      if (node.win) { out[node.win] = r; return; }
      var g = 2 * GI;
      if (node.dir === "h") {
        var w1 = Math.round((r.w - g) * node.ratio);
        lay(node.a, { x: r.x, y: r.y, w: w1, h: r.h }, out);
        lay(node.b, { x: r.x + w1 + g, y: r.y, w: r.w - w1 - g, h: r.h }, out);
      } else {
        var h1 = Math.round((r.h - g) * node.ratio);
        lay(node.a, { x: r.x, y: r.y, w: r.w, h: h1 }, out);
        lay(node.b, { x: r.x, y: r.y + h1 + g, w: r.w, h: r.h - h1 - g }, out);
      }
    }
    function layout(n) {
      n = n || S.ws;
      var sp = space(n);
      var rects = {};
      lay(sp.tree, area(), rects);
      Object.keys(S.wins).forEach(function (id) {
        var w = S.wins[id];
        if (w.ws !== n || w.gone) return;
        var r;
        if (sp.full === w.id) r = { x: 0, y: 0, w: W(), h: H() };
        else if (w.float) r = w.frect;
        else r = rects[w.id];
        if (!r) return;
        w.el.style.left = r.x + "px"; w.el.style.top = r.y + "px";
        w.el.style.width = r.w + "px"; w.el.style.height = r.h + "px";
        w.el.classList.toggle("is-full", sp.full === w.id);
        w.el.classList.toggle("is-float", !!w.float);
        w.el.classList.toggle("is-focus", sp.focus === w.id);
        if (w.relayout) { clearTimeout(w.rt); w.rt = setTimeout(w.relayout, motionless ? 0 : 230); }
      });
      paintBar();
    }
    function insertTiled(sp, id) {
      if (!sp.tree) { sp.tree = { win: id }; return; }
      var target = sp.focus && !S.wins[sp.focus].float ? findLeaf(sp.tree, sp.focus) : null;
      var ls = leaves(sp.tree);
      var leaf = target ? target.node : ls[ls.length - 1];
      var r = leaf.rect || area();
      var old = { win: leaf.win, rect: r };
      delete leaf.win;
      leaf.dir = r.w >= r.h ? "h" : "v";
      leaf.ratio = 0.5;
      leaf.a = old;
      leaf.b = { win: id };
    }
    function removeTiled(sp, id) {
      var f = findLeaf(sp.tree, id, null);
      if (!f) return;
      if (!f.parent) { sp.tree = null; return; }
      var p = f.parent, sib = p.a === f.node ? p.b : p.a;
      Object.keys(p).forEach(function (k) { delete p[k]; });
      Object.keys(sib).forEach(function (k) { p[k] = sib[k]; });
    }

    /* ---------------- Workspaces ---------------- */
    var wsEls = {};
    function wsEl(n) {
      if (!wsEls[n]) {
        var e = el("div", "svd-ws");
        e.hidden = n !== S.ws;
        wsHost.appendChild(e);
        wsEls[n] = e;
      }
      return wsEls[n];
    }
    function goWs(n) {
      if (n === S.ws) return;
      var from = S.ws, fwd = n > from;
      var a = wsEl(from), b = wsEl(n);
      S.ws = n;
      b.hidden = false;
      if (!motionless) {
        a.className = "svd-ws " + (fwd ? "is-to-l" : "is-to-r");
        b.className = "svd-ws " + (fwd ? "is-from-r" : "is-from-l");
        setTimeout(function () { if (S.ws !== from) { a.hidden = true; a.className = "svd-ws"; } b.className = "svd-ws"; }, 270);
      } else { a.hidden = true; }
      layout(n);
      refocus();
    }
    function wsUsed(n) { return Object.keys(S.wins).some(function (k) { return S.wins[k].ws === n && !S.wins[k].gone; }); }

    /* ---------------- Windows ---------------- */
    function focusWin(id) {
      var sp = space(S.ws);
      if (id && sp.focus && sp.focus !== id) S.lastWin = sp.focus;
      sp.focus = id || null;
      Object.keys(S.wins).forEach(function (k) { var w = S.wins[k]; if (w.ws === S.ws) w.el.classList.toggle("is-focus", w.id === sp.focus); });
      paintBar();
      refocus();
    }
    function focused() { var sp = space(S.ws); return sp.focus ? S.wins[sp.focus] : null; }
    function openWin(kind, arg) {
      var id = "w" + (S.nextId++);
      var sp = space(S.ws);
      var e = el("div", "svd-win" + (motionless ? "" : " is-new"));
      e.setAttribute("role", "group");
      var w = { id: id, kind: kind, ws: S.ws, el: e, float: false, title: "" };
      S.wins[id] = w;
      wsEl(S.ws).appendChild(e);
      if (sp.full) sp.full = null;
      layout();
      insertTiled(sp, id);
      e.addEventListener("mousedown", function () { if (focused() !== w) focusWin(id); });
      if (kind === "term") makeTerm(w, arg);
      else if (kind === "edit") makeEditor(w, arg);
      else if (kind === "files") makeFiles(w, arg);
      e.setAttribute("aria-label", w.title);
      setTimeout(function () { e.classList.remove("is-new"); }, 240);
      focusWin(id);
      layout();
      return w;
    }
    function closeWin(w) {
      w = w || focused();
      if (!w) return;
      var sp = space(w.ws);
      if (!w.float) removeTiled(sp, w.id);
      if (sp.full === w.id) sp.full = null;
      w.gone = true;
      w.el.classList.add("is-gone");
      setTimeout(function () { if (w.el.parentNode) w.el.parentNode.removeChild(w.el); delete S.wins[w.id]; paintBar(); }, motionless ? 0 : 150);
      var rest = Object.keys(S.wins).map(function (k) { return S.wins[k]; }).filter(function (x) { return x.ws === w.ws && !x.gone; });
      var next = S.lastWin && S.wins[S.lastWin] && !S.wins[S.lastWin].gone && S.wins[S.lastWin].ws === w.ws ? S.wins[S.lastWin] : rest[rest.length - 1];
      sp.focus = null;
      layout(w.ws);
      if (w.ws === S.ws) focusWin(next ? next.id : null);
    }
    function center(r) { return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; }
    function rectOf(w) { return { x: w.el.offsetLeft, y: w.el.offsetTop, w: w.el.offsetWidth, h: w.el.offsetHeight }; }
    function neighbour(w, dir, tiledOnly) {
      var c = center(rectOf(w)), best = null, bd = Infinity;
      Object.keys(S.wins).forEach(function (k) {
        var o = S.wins[k];
        if (o === w || o.ws !== S.ws || o.gone || (tiledOnly && o.float)) return;
        var r = rectOf(o), oc = center(r);
        var dx = oc.x - c.x, dy = oc.y - c.y;
        var ok = dir === "left" ? dx < -4 : dir === "right" ? dx > 4 : dir === "up" ? dy < -4 : dy > 4;
        if (!ok) return;
        var main = dir === "left" || dir === "right" ? Math.abs(dx) : Math.abs(dy);
        var side = dir === "left" || dir === "right" ? Math.abs(dy) : Math.abs(dx);
        var d = main + side * 2;
        if (d < bd) { bd = d; best = o; }
      });
      return best;
    }
    function moveFocus(dir) {
      var w = focused();
      if (!w) { var any = Object.keys(S.wins).map(function (k) { return S.wins[k]; }).filter(function (x) { return x.ws === S.ws && !x.gone; })[0]; if (any) focusWin(any.id); return; }
      var n = neighbour(w, dir, false);
      if (n) focusWin(n.id);
    }
    function moveWin(dir) {
      var w = focused();
      if (!w) return;
      if (w.float) {
        var d = 40, r = w.frect;
        if (dir === "left") r.x -= d; if (dir === "right") r.x += d; if (dir === "up") r.y -= d; if (dir === "down") r.y += d;
        r.x = clamp(r.x, 0, W() - 80); r.y = clamp(r.y, 0, H() - 80);
        layout();
        return;
      }
      var n = neighbour(w, dir, true);
      if (!n) return;
      var sp = space(S.ws);
      var a = findLeaf(sp.tree, w.id), b = findLeaf(sp.tree, n.id);
      if (a && b) { a.node.win = n.id; b.node.win = w.id; }
      layout();
    }
    function toggleFloat() {
      var w = focused();
      if (!w) return;
      var sp = space(S.ws);
      if (w.float) { w.float = false; insertTiled(sp, w.id); }
      else {
        removeTiled(sp, w.id);
        w.float = true;
        var fw = Math.min(Math.round(W() * 0.55), 900), fh = Math.min(Math.round((H() - barH()) * 0.6), 620);
        w.frect = { x: Math.round((W() - fw) / 2), y: Math.round((H() - barH() - fh) / 2) + (S.barTop ? barH() : 0), w: fw, h: fh };
      }
      layout();
    }
    function toggleFull() {
      var w = focused();
      if (!w) return;
      var sp = space(S.ws);
      sp.full = sp.full === w.id ? null : w.id;
      layout();
    }
    function sendTo(n) {
      var w = focused();
      if (!w || n === S.ws) return;
      var sp = space(S.ws);
      if (!w.float) removeTiled(sp, w.id);
      if (sp.full === w.id) sp.full = null;
      sp.focus = null;
      layout(S.ws);
      w.ws = n;
      wsEl(n).appendChild(w.el);
      var to = space(n);
      if (!w.float) { lay(to.tree, area(), {}); insertTiled(to, w.id); }
      to.focus = w.id;
      goWs(n);
      layout(n);
    }

    /* ---------------- The fake home: a few folders and real files ---------------- */
    var HOME = "/home/you";
    var FILES = OS.files || {};
    var TOML = ["schema_version = 1", "", "[appearance]", 'theme = "' + S.theme + '"', "reduced_motion = false", 'font = "JetBrains Mono"  # not applied yet', "", "[update]", "snapshot_before_update = true", "keep_snapshots = 10", 'channel = "stable"  # not applied yet', "", "[[project]]", 'name = "simurvan"', 'path = "~/code/simurvan"', 'icon = "code"', ""].join("\n");
    var tree = { d: {} };
    function lookupRel(path) { var node = tree, parts = path.split("/"); for (var i = 0; i < parts.length; i++) { if (!node.d || !node.d[parts[i]]) return null; node = node.d[parts[i]]; } return node; }
    function put(path, content) {
      var parts = path.split("/"), node = tree;
      for (var i = 0; i < parts.length - 1; i++) { node.d[parts[i]] = node.d[parts[i]] || { d: {} }; node = node.d[parts[i]]; }
      node.d[parts[parts.length - 1]] = content === null ? { d: {} } : { f: content };
    }
    put(".config/simurvan/system.toml", TOML);
    Object.keys(FILES).forEach(function (p) { put(p, FILES[p]); });
    ["code/simurvan/crates", "code/simurvan/shell", "Documents", "Downloads", "Pictures/Screenshots", "Videos"].forEach(function (p) { if (!lookupRel(p)) put(p, null); });
    // The folder names of simurlabs/os's crates/ and shell/ (names only, no files).
    ["cli", "config", "doctor", "install-core", "installer", "status", "system", "theme"].forEach(function (c) { put("code/simurvan/crates/simurvan-" + c, null); });
    ["bar", "components", "greeter", "launcher", "panels", "services", "settings"].forEach(function (c) { put("code/simurvan/shell/" + c, null); });
    put("code/simurvan/Cargo.toml", '[workspace]\nmembers = ["crates/*"]\nresolver = "2"\n\n[workspace.package]\nlicense = "GPL-3.0-or-later"\n');
    function norm(cwd, p) {
      if (!p || p === "~") return HOME;
      if (p.indexOf("~/") === 0) p = HOME + p.slice(1);
      else if (p[0] !== "/") p = cwd + "/" + p;
      var out = [];
      p.split("/").forEach(function (s) { if (!s || s === ".") return; if (s === "..") out.pop(); else out.push(s); });
      return "/" + out.join("/");
    }
    function lookup(abs) {
      if (abs === HOME) return tree;
      if (abs.indexOf(HOME + "/") !== 0) return abs === "/" || abs === "/home" ? { d: { you: tree } } : null;
      var node = tree;
      var parts = abs.slice(HOME.length + 1).split("/");
      for (var i = 0; i < parts.length; i++) { if (!node.d || !node.d[parts[i]]) return null; node = node.d[parts[i]]; }
      return node;
    }
    function tilde(abs) { return abs === HOME ? "~" : abs.indexOf(HOME + "/") === 0 ? "~" + abs.slice(HOME.length) : abs; }

    /* ---------------- The terminal: foot with Simurvan's prompt ---------------- */
    function makeTerm(w, startDir) {
      w.title = T("app_terminal");
      var body = el("div", "svd-term");
      w.el.appendChild(body);
      var st = { cwd: startDir || HOME, lines: [], input: "", hist: [], hi: -1, code: 0, busy: false, first: true };
      w.term = st;
      function prompt() {
        var t = tilde(st.cwd);
        var cut = t.lastIndexOf("/");
        var parent = t === "~" ? "" : t.slice(0, cut + 1), name = t === "~" ? "~" : t.slice(cut + 1);
        var branch = /\/code\/simurvan/.test(st.cwd) ? '  <span class="t">main</span>' : "";
        return '<span class="m">' + esc(parent) + '</span><span class="b">' + esc(name) + "</span>" + branch + " " + (st.code ? '<span class="e">' + st.code + " \u203a</span>" : '<span class="a">\u203a</span>') + " ";
      }
      function render() {
        var html = st.lines.map(function (l) { return "<p>" + l + "</p>"; }).join("");
        if (!st.busy) html += (st.first ? "" : "") + "<p>" + prompt() + esc(st.input) + '<span class="svd-caret"></span></p>';
        body.innerHTML = html;
        body.scrollTop = body.scrollHeight;
      }
      function out(s) { st.lines.push(s); if (st.lines.length > 400) st.lines.shift(); }
      function outText(s, cls) { String(s).split("\n").forEach(function (x) { out(cls ? '<span class="' + cls + '">' + esc(x) + "</span>" : esc(x)); }); }
      function done(code) { st.code = code || 0; st.busy = false; out(""); render(); }
      w.key = function (e) {
        if (st.busy) { if (e.ctrlKey && (e.key === "c" || e.key === "C")) { st.busy = false; st.cancel = true; out("^C"); done(130); } return true; }
        var k = e.key;
        if (e.ctrlKey && (k === "l" || k === "L")) { st.lines = []; render(); return true; }
        if (e.ctrlKey && (k === "c" || k === "C")) { out(prompt() + esc(st.input) + "^C"); st.input = ""; done(130); return true; }
        if (e.ctrlKey && (k === "u" || k === "U")) { st.input = ""; render(); return true; }
        if (e.ctrlKey || e.metaKey || e.altKey) return false;
        if (k === "Enter") { run(); return true; }
        if (k === "Backspace") { st.input = st.input.slice(0, -1); render(); return true; }
        if (k === "ArrowUp") { if (st.hist.length) { st.hi = st.hi < 0 ? st.hist.length - 1 : Math.max(0, st.hi - 1); st.input = st.hist[st.hi]; render(); } return true; }
        if (k === "ArrowDown") { if (st.hi >= 0) { st.hi += 1; st.input = st.hi >= st.hist.length ? "" : st.hist[st.hi]; if (st.hi >= st.hist.length) st.hi = -1; render(); } return true; }
        if (k === "Tab") { complete(); return true; }
        if (k.length === 1) { st.input += k; render(); return true; }
        return false;
      };
      w.text = function (s) { if (!st.busy) { st.input += s; render(); } };
      function complete() {
        var m = /(\S*)$/.exec(st.input), word = m[1];
        var cmds = ["simurvan", "ls", "cd", "cat", "clear", "help", "nvim", "pwd", "echo", "exit", "whoami", "sudo"];
        var subs = ["doctor", "update", "rollback", "theme", "appearance", "config", "status", "help"];
        var cands;
        if (st.input.indexOf(" ") < 0) cands = cmds;
        else if (/^(sudo )?simurvan \S*$/.test(st.input)) cands = subs;
        else if (/^simurvan theme apply (--theme )?\S*$/.test(st.input)) cands = themes.map(function (x) { return x.id; });
        else {
          var dir = word.lastIndexOf("/") >= 0 ? word.slice(0, word.lastIndexOf("/") + 1) : "";
          var node = lookup(norm(st.cwd, dir || "."));
          cands = node && node.d ? Object.keys(node.d).map(function (n) { return dir + n + (node.d[n].d ? "/" : ""); }) : [];
        }
        var hits = cands.filter(function (c) { return c.indexOf(word) === 0; });
        if (hits.length === 1) { st.input = st.input.slice(0, st.input.length - word.length) + hits[0] + (hits[0].slice(-1) === "/" ? "" : " "); render(); }
        else if (hits.length > 1) { out(prompt() + esc(st.input)); out(esc(hits.join("  "))); render(); }
      }
      function run() {
        var line = st.input.trim();
        out(prompt() + esc(st.input));
        st.input = ""; st.hi = -1;
        if (!line) { st.code = 0; render(); return; }
        st.hist.push(line);
        var sudo = /^sudo\s+/.test(line);
        var args = line.replace(/^sudo\s+/, "").split(/\s+/);
        var cmd = args[0];
        var R = commands[cmd];
        if (!R) { outText(cmd + ": not in this browser demo. Type help to see what is."); done(127); return; }
        R(args.slice(1), sudo);
      }
      var commands = {
        help: function () {
          outText(T("term_help"));
          done(0);
        },
        clear: function () { st.lines = []; st.code = 0; render(); },
        pwd: function () { outText(st.cwd); done(0); },
        whoami: function () { outText("you"); done(0); },
        echo: function (a) { outText(a.join(" ")); done(0); },
        exit: function () { closeWin(w); },
        ls: function (a) {
          var all = a.indexOf("-a") >= 0 || a.indexOf("-la") >= 0;
          var p = a.filter(function (x) { return x[0] !== "-"; })[0];
          var abs = norm(st.cwd, p || ".");
          var node = lookup(abs);
          if (!node) { outText("ls: cannot access '" + (p || "") + "': No such file or directory"); done(2); return; }
          if (node.f !== undefined) { outText(p); done(0); return; }
          var names = Object.keys(node.d).filter(function (n) { return all || n[0] !== "."; }).sort();
          out(names.map(function (n) { return node.d[n].d ? '<span class="d">' + esc(n) + "</span>" : esc(n); }).join("  "));
          done(0);
        },
        cd: function (a) {
          var abs = norm(st.cwd, a[0] || "~");
          var node = lookup(abs);
          if (!node || !node.d) { outText("bash: cd: " + a[0] + ": No such file or directory"); done(1); return; }
          st.cwd = abs; done(0);
        },
        cat: function (a) {
          if (!a[0]) { done(0); return; }
          var node = lookup(norm(st.cwd, a[0]));
          if (!node) { outText("cat: " + a[0] + ": No such file or directory"); done(1); return; }
          if (node.d) { outText("cat: " + a[0] + ": Is a directory"); done(1); return; }
          outText(node.f.replace(/\n$/, ""));
          done(0);
        },
        nvim: function (a) { done(0); openWin("edit", a[0] ? norm(st.cwd, a[0]) : null); },
        vim: function (a) { commands.nvim(a); },
        simurvan: function (a, sudo) { simurvanCmd(a, sudo); }
      };
      function slow(list, gap, fin) {
        st.busy = true; st.cancel = false; render();
        var i = 0;
        (function next() {
          if (st.cancel) return;
          if (i >= list.length) { fin(); return; }
          var x = list[i++];
          if (typeof x === "function") x(); else out(x);
          render();
          setTimeout(next, motionless ? 20 : gap);
        })();
      }
      function okRow(id, s) { var pad = (id + "              ").slice(0, 14); return '<span class="ok">[ ok ]</span> ' + esc(pad) + " " + esc(s); }
      function simurvanCmd(a, sudo) {
        var sub = a[0] || "--help";
        if (sub === "--help" || sub === "help" || sub === "-h") {
          outText("Simurvan: the system that remembers your work\n\nUsage: simurvan <COMMAND>\n\nCommands:");
          [["doctor", "Read-only health checks for this machine. Safe to run anytime."], ["config", "Work with system.toml."], ["theme", "Built-in themes: list, check, and render app configs."], ["status", "Machine status as JSON (Wi-Fi, battery, brightness, ...)."], ["update", "Upgrade the system between two snapshots; a failed or broken upgrade is undone automatically. Needs root."], ["rollback", "Make an earlier snapshot the whole system again, from the next boot. Needs root."], ["appearance", "The Appearance page in the Simurvan menu."]].forEach(function (r) { out('  <span class="b">' + esc((r[0] + "            ").slice(0, 12)) + "</span>" + esc(r[1])); });
          outText("\n" + T("term_demo_note"), "m");
          done(0); return;
        }
        if (sub === "doctor") {
          var rows = [
            '<span class="m">' + esc(T("term_doctor_note")) + "</span>",
            okRow("os", "Simurvan (Arch Linux)"),
            okRow("uefi", "booted in UEFI mode"),
            okRow("root-fs", "/ is btrfs"),
            okRow("rollback", "@ and @snapshots on /dev/nvme0n1p2: updates and rollback are safe"),
            okRow("update", "no unfinished update; snapper filter in place"),
            okRow("boot", "Limine: config, both fallback slots, EFI binaries and firmware entry in order; the current kernel is the default"),
            okRow("pacman", "pacman found"),
            okRow("snapper", "snapper found"),
            okRow("config", HOME + "/.config/simurvan/system.toml is valid"),
            "",
            "All checks passed."
          ];
          slow(rows, 90, function () { done(0); });
          return;
        }
        if (sub === "update") {
          if (a.indexOf("--dry-run") < 0 && !sudo) { outText("error: simurvan update needs root: run it with sudo", "e"); done(2); return; }
          if (a.indexOf("--dry-run") >= 0) { outText("Everything is up to date."); done(0); return; }
          var lg = T("upd_log");
          var seq = lg.map(function (x, i) { return i < 7 ? '<span class="ok">[' + (i + 1) + "/7]</span> " + esc(x) : '<span class="b">' + esc(x) + "</span>"; });
          slow(seq, 520, function () { done(0); notify("Simurvan", T("n_update_s"), T("n_update_b")); });
          return;
        }
        if (sub === "rollback") {
          if (!sudo) { outText("error: simurvan rollback needs root: run it with sudo", "e"); done(2); return; }
          if (a[1] === "--list") {
            outText(T("term_sample"), "m");
            out('<span class="b">  #  date              kind    description</span>');
            ["  1  2026-12-15 09:12  single  Simurvan as installed", "  2  2026-12-18 21:40  before  simurvan update", "  3  2026-12-18 21:43  after   simurvan update"].forEach(function (x) { outText(x); });
            done(0); return;
          }
          outText(T("term_rollback_note"), "m"); done(0); return;
        }
        if (sub === "theme") {
          var what = a[1];
          if (what === "list") {
            ["calm", "valley", "porcelain", "sunrise", "lapis", "soar", "dawn", "night", "sunset", "lagoon"].forEach(function (id) {
              var th = byId[id];
              if (th) out(esc(id) + "\t" + (th.variant === "light" ? "Light" : "Dark") + "\t" + esc(th.name));
            });
            done(0); return;
          }
          if (what === "check") { outText((a[2] || S.theme) + ": ok"); done(0); return; }
          if (what === "apply") {
            var name = a[2] === "--theme" ? a[3] : a[2];
            name = name || S.theme;
            if (!byId[name]) { outText("error: unknown theme `" + name + "`; `simurvan theme list` names them", "e"); done(2); return; }
            out("wrote " + esc(HOME) + "/.config/simurvan/theme.json (" + esc(name) + ")");
            out("wrote " + esc(HOME) + "/.config/simurvan/nvim-theme.lua (" + esc(name) + ")");
            outText(T("term_more_files"), "m");
            keepTheme(name);
            done(0); return;
          }
          outText("Usage: simurvan theme <list|check|new|render|apply>"); done(2); return;
        }
        if (sub === "appearance") {
          if (a[1] === "set") {
            var ti = a.indexOf("--theme");
            if (ti > 0 && byId[a[ti + 1]]) { keepTheme(a[ti + 1]); done(0); return; }
            outText("Usage: simurvan appearance set --theme <theme>"); done(2); return;
          }
          out(esc('{"theme": "' + S.theme + '", "by_hour": false, "accent": "theme", "border": 2, "gaps": 6, "text": "normal", "edge": "hairline"}'));
          done(0); return;
        }
        if (sub === "config") {
          if (a[1] === "check") { outText(HOME + "/.config/simurvan/system.toml is valid"); done(0); return; }
          if (a[1] === "path") { outText(HOME + "/.config/simurvan/system.toml"); done(0); return; }
          outText("Usage: simurvan config <path|check|get|init>"); done(2); return;
        }
        if (sub === "status") {
          out(esc("{"));
          out(esc('  "wifi": ' + (S.wifi ? '{"ssid": "Simurgh-5G", "signal": 78}' : "null") + ","));
          out(esc('  "battery": ' + (S.battery ? '{"percent": ' + S.battery.p + "}" : "null") + ","));
          out(esc('  "brightness": ' + S.bright + ","));
          out(esc('  "dnd": ' + S.dnd + ","));
          out(esc('  "night_light": ' + S.night));
          out(esc("}"));
          done(0); return;
        }
        outText("error: unrecognized subcommand '" + sub + "'\n\nFor more information, try '--help'.", "e");
        done(2);
      }
      w.run = function (line) { st.input = line; run(); };
      render();
    }

    /* ---------------- The editor: Simurvan's Neovim ---------------- */
    function hl(line, ft) {
      var s = esc(line);
      if (ft === "toml") {
        if (/^\s*#/.test(line)) return '<span class="cm">' + s + "</span>";
        if (/^\s*\[/.test(line)) return '<span class="kw">' + s + "</span>";
        return s.replace(/(&quot;[^&]*&quot;)/g, '<span class="st">$1</span>').replace(/=\s*(true|false|-?\d[\d.]*)/g, '= <span class="nu">$1</span>').replace(/(#[^&]*)$/, '<span class="cm">$1</span>');
      }
      if (ft === "md") {
        if (/^#/.test(line)) return '<span class="hd">' + s + "</span>";
        return s.replace(/(`[^`]+`)/g, '<span class="st">$1</span>');
      }
      return s;
    }
    function makeEditor(w, path) {
      w.title = T("app_editor");
      var box = el("div", "svd-nv");
      w.el.appendChild(box);
      var st = { buf: null, cy: 0, cx: 0, mode: "n", cmd: "", pend: "", pick: null, wk: false, msg: "" };
      w.nv = st;
      function openFile(abs) {
        var node = lookup(abs);
        var text = node && node.f !== undefined ? node.f : "";
        st.buf = { path: abs, lines: text.replace(/\n$/, "").split("\n"), ft: /\.toml$/.test(abs) ? "toml" : /\.md$/.test(abs) ? "md" : "", isNew: !node };
        st.cy = 0; st.cx = 0; st.mode = "n"; st.msg = node ? "\"" + tilde(abs) + "\" " + st.buf.lines.length + "L" : "\"" + tilde(abs) + "\" [New]";
        render();
      }
      function render() {
        var html = "";
        if (!st.buf) {
          var bird = (OS.nvim_bird || []).map(esc).join("\n");
          html += '<div class="svd-nv__start"><div class="svd-nv__bird">' + bird + '</div><p class="svd-nv__title">S I M U R V A N</p><p class="svd-nv__sub">Neovim, ready with no network</p><div class="svd-nv__acts">' +
            (OS.nvim_start || []).map(function (a) { return "<span><b>" + esc(a.key) + "</b>  " + esc(a.title) + "</span>"; }).join("") + "</div></div>";
        } else {
          var rows = Math.max(1, Math.floor((box.clientHeight || 400) / (parseFloat(getComputedStyle(box).fontSize) * 1.45)) - 3);
          var top = clamp(st.cy - Math.floor(rows / 2), 0, Math.max(0, st.buf.lines.length - rows));
          html += '<div class="svd-nv__buf">';
          for (var i = top; i < Math.min(st.buf.lines.length, top + rows); i++) {
            var ln = st.buf.lines[i];
            var body;
            if (i === st.cy) {
              var cx = clamp(st.cx, 0, Math.max(0, ln.length - (st.mode === "i" ? 0 : 1)));
              var ch = ln[cx] || " ";
              body = hl(ln.slice(0, cx), st.buf.ft) + '<span class="svd-nv__cur' + (st.mode === "i" ? " is-bar" : "") + '">' + esc(ch) + "</span>" + esc(ln.slice(cx + 1));
            } else body = hl(ln, st.buf.ft);
            html += '<div class="svd-nv__ln' + (i === st.cy ? " is-cur" : "") + '"><span class="svd-nv__nr">' + (i === st.cy ? i + 1 : Math.abs(i - st.cy)) + "</span><span>" + (body || " ") + "</span></div>";
          }
          html += "</div>";
        }
        var name = st.buf ? tilde(st.buf.path) : "Simurvan";
        var cut = name.lastIndexOf("/");
        html += '<div class="svd-nv__st"><span class="svd-nv__mode' + (st.mode === "i" ? " is-insert" : "") + '">' + (st.mode === "i" ? "INSERT" : st.mode === "c" ? "COMMAND" : "NORMAL") + "</span><span>" +
          (st.buf ? '<span style="color:var(--c-muted)">' + esc(name.slice(0, cut + 1)) + '</span><b style="color:var(--c-text)">' + esc(name.slice(cut + 1)) + "</b>" + (st.buf.dirty ? ' <span style="color:var(--c-accent)">\u25cf</span>' : "") : "<b>Simurvan</b>") +
          '</span><span class="grow"></span>' + (st.buf ? "<span>" + (st.buf.ft || "text") + "</span><span>" + (st.cy + 1) + ":" + (st.cx + 1) + "</span>" : "") + "</div>";
        html += '<div class="svd-nv__cmd">' + (st.mode === "c" ? ":" + esc(st.cmd) + "\u2588" : esc(st.msg)) + "</div>";
        if (st.pick) {
          html += '<div class="svd-nv__pick"><p class="q">&gt; ' + esc(st.pick.q) + "\u2588</p>" + st.pick.items.filter(function (x) { return x.toLowerCase().indexOf(st.pick.q.toLowerCase()) >= 0; }).slice(0, 14).map(function (x, i) { return "<p" + (i === st.pick.i ? ' class="is-sel"' : "") + ">" + esc(tilde(x)) + "</p>"; }).join("") + "</div>";
        }
        if (st.wk) {
          html += '<div class="svd-nv__wk">' + [["f", "find"], ["c", "code"], ["g", "git"], ["d", "debug"], ["t", "tests"], ["u", "turn on or off"], ["e", "files"], ["?", "every key"], ["q", "quit"]].map(function (x) { return "<span><b>" + x[0] + "</b> \u2192 " + x[1] + "</span>"; }).join("") + "</div>";
        }
        box.innerHTML = html;
      }
      function allFiles() {
        var out = [];
        (function walk(node, p) { Object.keys(node.d).forEach(function (n) { var c = node.d[n]; if (c.d) walk(c, p + "/" + n); else out.push(p + "/" + n); }); })(tree, HOME);
        return out;
      }
      function line() { return st.buf.lines[st.cy]; }
      function exec(cmd) {
        var m;
        if (cmd === "q" || cmd === "q!" || cmd === "qa" || cmd === "wq" || cmd === "x") { closeWin(w); return; }
        if (cmd === "w") { if (st.buf) { st.buf.dirty = false; st.msg = "\"" + tilde(st.buf.path) + "\" " + st.buf.lines.length + "L written (" + T("not_saved") + ")"; } return; }
        if ((m = /^e\s+(.+)$/.exec(cmd))) { openFile(norm(HOME, m[1])); return; }
        st.msg = "E492: Not an editor command: " + cmd;
      }
      w.key = function (e) {
        var k = e.key;
        if (e.metaKey || e.altKey) return false;
        if (st.pick) {
          var list = st.pick.items.filter(function (x) { return x.toLowerCase().indexOf(st.pick.q.toLowerCase()) >= 0; });
          if (k === "Escape") st.pick = null;
          else if (k === "Enter") { var f = list[st.pick.i]; st.pick = null; if (f) openFile(f); }
          else if (k === "ArrowDown" || (e.ctrlKey && k === "j")) st.pick.i = Math.min(list.length - 1, st.pick.i + 1);
          else if (k === "ArrowUp" || (e.ctrlKey && k === "k")) st.pick.i = Math.max(0, st.pick.i - 1);
          else if (k === "Backspace") { st.pick.q = st.pick.q.slice(0, -1); st.pick.i = 0; }
          else if (k.length === 1 && !e.ctrlKey) { st.pick.q += k; st.pick.i = 0; }
          render(); return true;
        }
        if (st.wk) { st.wk = false; if (k === "q") { closeWin(w); return true; } if (k === "f" || k === "e" || k === " ") st.pick = { q: "", i: 0, items: allFiles() }; render(); return true; }
        if (!st.buf) {
          var a = (OS.nvim_start || []).filter(function (x) { return x.key === k; })[0];
          if (!a) { if (k === ":") { st.mode = "c"; st.cmd = ""; render(); return true; } return k.length === 1; }
          if (k === "q") closeWin(w);
          else if (k === "f" || k === "r" || k === "e" || k === "p") { st.pick = { q: "", i: 0, items: k === "p" ? [HOME + "/code/simurvan/themes/sunset.toml", HOME + "/code/simurvan/docs/THEMES.md"] : allFiles() }; render(); }
          else if (k === "n") { st.buf = { path: HOME + "/untitled", lines: [""], ft: "", isNew: true }; st.mode = "i"; render(); }
          else { st.msg = T("nv_not_here"); render(); }
          return true;
        }
        if (st.mode === "c") {
          if (k === "Escape") { st.mode = "n"; st.cmd = ""; }
          else if (k === "Enter") { st.mode = "n"; exec(st.cmd.trim()); st.cmd = ""; }
          else if (k === "Backspace") { if (!st.cmd) st.mode = "n"; st.cmd = st.cmd.slice(0, -1); }
          else if (k.length === 1) st.cmd += k;
          if (S.wins[w.id]) render();
          return true;
        }
        if (st.mode === "i") {
          var L0 = line();
          if (k === "Escape") { st.mode = "n"; st.cx = Math.max(0, st.cx - 1); }
          else if (k === "Enter") { st.buf.lines.splice(st.cy + 1, 0, L0.slice(st.cx)); st.buf.lines[st.cy] = L0.slice(0, st.cx); st.cy++; st.cx = 0; st.buf.dirty = true; }
          else if (k === "Backspace") { if (st.cx > 0) { st.buf.lines[st.cy] = L0.slice(0, st.cx - 1) + L0.slice(st.cx); st.cx--; st.buf.dirty = true; } }
          else if (k === "ArrowLeft") st.cx = Math.max(0, st.cx - 1);
          else if (k === "ArrowRight") st.cx = Math.min(L0.length, st.cx + 1);
          else if (k === "ArrowUp") st.cy = Math.max(0, st.cy - 1);
          else if (k === "ArrowDown") st.cy = Math.min(st.buf.lines.length - 1, st.cy + 1);
          else if (k.length === 1 && !e.ctrlKey) { st.buf.lines[st.cy] = L0.slice(0, st.cx) + k + L0.slice(st.cx); st.cx++; st.buf.dirty = true; }
          else if (e.ctrlKey && k === "s") exec("w");
          else return false;
          render(); return true;
        }
        var n = st.buf.lines.length;
        if (e.ctrlKey && k === "s") exec("w");
        else if (k === "j" || k === "ArrowDown") st.cy = Math.min(n - 1, st.cy + 1);
        else if (k === "k" || k === "ArrowUp") st.cy = Math.max(0, st.cy - 1);
        else if (k === "h" || k === "ArrowLeft") st.cx = Math.max(0, Math.min(st.cx, line().length - 1) - 1);
        else if (k === "l" || k === "ArrowRight") st.cx = Math.min(Math.max(0, line().length - 1), st.cx + 1);
        else if (k === "0") st.cx = 0;
        else if (k === "$") st.cx = Math.max(0, line().length - 1);
        else if (k === "G") st.cy = n - 1;
        else if (k === "g") { if (st.pend === "g") { st.cy = 0; st.pend = ""; } else { st.pend = "g"; return true; } }
        else if (k === "w") { var mm = /^\S*\s+/.exec(line().slice(st.cx)); st.cx = mm ? st.cx + mm[0].length : st.cx; }
        else if (k === "b") { var bb = /\S+\s*$/.exec(line().slice(0, st.cx)); st.cx = bb ? bb.index : 0; }
        else if (k === "x") { var Lx = line(); st.buf.lines[st.cy] = Lx.slice(0, st.cx) + Lx.slice(st.cx + 1); st.buf.dirty = true; }
        else if (k === "d") { if (st.pend === "d") { st.buf.lines.splice(st.cy, 1); if (!st.buf.lines.length) st.buf.lines = [""]; st.cy = Math.min(st.cy, st.buf.lines.length - 1); st.pend = ""; st.buf.dirty = true; } else { st.pend = "d"; return true; } }
        else if (k === "i") st.mode = "i";
        else if (k === "a") { st.mode = "i"; st.cx = Math.min(line().length, st.cx + 1); }
        else if (k === "A") { st.mode = "i"; st.cx = line().length; }
        else if (k === "o") { st.buf.lines.splice(st.cy + 1, 0, ""); st.cy++; st.cx = 0; st.mode = "i"; st.buf.dirty = true; }
        else if (k === ":") { st.mode = "c"; st.cmd = ""; }
        else if (k === " ") st.wk = true;
        else if (k === "-") { st.pick = { q: "", i: 0, items: allFiles() }; }
        else if (k === "Escape") st.msg = "";
        else return k.length === 1;
        st.pend = "";
        render(); return true;
      };
      w.text = function (s) { if (st.mode === "i" && st.buf) { var L0 = line(); st.buf.lines[st.cy] = L0.slice(0, st.cx) + s + L0.slice(st.cx); st.cx += s.length; render(); } };
      w.relayout = render;
      if (path) openFile(path); else render();
    }

    /* ---------------- Files: a plain folder view (an approximation) ---------------- */
    function makeFiles(w, startDir) {
      w.title = T("app_files");
      var pathBar = el("div", "svd-files__path");
      var grid = el("div", "svd-files");
      w.el.appendChild(pathBar); w.el.appendChild(grid);
      var st = { cwd: startDir || HOME, sel: 0 };
      w.files = st;
      function items() { var node = lookup(st.cwd); return node ? Object.keys(node.d).filter(function (n) { return n[0] !== "."; }).sort().map(function (n) { return { n: n, dir: !!node.d[n].d }; }) : []; }
      function render() {
        var it = items();
        pathBar.textContent = tilde(st.cwd);
        grid.innerHTML = it.map(function (x, i) { return '<div class="svd-file' + (x.dir ? "" : " is-file") + (i === st.sel ? " is-sel" : "") + '">' + icon(x.dir ? "folder" : "book-open") + "<span>" + esc(x.n) + "</span></div>"; }).join("") || '<p class="svd-empty">' + esc(T("files_empty")) + "</p>";
        Array.prototype.forEach.call(grid.children, function (c, i) { c.addEventListener("dblclick", function () { st.sel = i; enter(); }); c.addEventListener("click", function () { st.sel = i; render(); }); });
      }
      function enter() { var x = items()[st.sel]; if (!x) return; if (x.dir) { st.cwd = st.cwd + "/" + x.n; st.sel = 0; render(); } else openWin("edit", st.cwd + "/" + x.n); }
      w.key = function (e) {
        var n = items().length, cols = Math.max(1, Math.floor(grid.clientWidth / 102));
        var k = e.key;
        if (k === "ArrowRight") st.sel = Math.min(n - 1, st.sel + 1);
        else if (k === "ArrowLeft") st.sel = Math.max(0, st.sel - 1);
        else if (k === "ArrowDown") st.sel = Math.min(n - 1, st.sel + cols);
        else if (k === "ArrowUp") st.sel = Math.max(0, st.sel - cols);
        else if (k === "Enter") { enter(); return true; }
        else if (k === "Backspace") { if (st.cwd !== HOME) { st.cwd = st.cwd.slice(0, st.cwd.lastIndexOf("/")); st.sel = 0; } }
        else return false;
        render(); return true;
      };
      render();
    }

    /* ---------------- The bar ---------------- */
    var cells = {};
    function cellHtml() {
      var h = "";
      h += '<div class="svd-bar__l">';
      h += '<button class="svd-cell svd-launch" data-cell="launch" aria-label="' + esc(T("menu")) + '">' + BIRD + "</button>";
      h += '<div class="svd-wsl" data-wsl></div>';
      h += '<span class="svd-sep svd-full-only"></span>';
      h += '<button class="svd-cell svd-full-only" data-cell="project" data-letter="O"><span class="svd-badge">O</span><i style="width:8px;height:8px;border-radius:8px;background:var(--c-accent)"></i><span class="strong">simurvan</span>' + icon("git-branch") + '<span class="mut">main</span><span class="turq">+3</span></button>';
      h += '<span class="svd-sep" data-focus-sep hidden></span><button class="svd-cell" data-cell="focus" data-letter="T" hidden><span class="svd-badge">T</span><span class="svd-focus-bar"><i></i></span><span class="lbl tnum" data-focus-l></span></button>';
      h += "</div>";
      h += '<button class="svd-cell svd-clock" data-cell="calendar" data-letter="C"><span class="svd-badge">C</span><span class="strong tnum" data-time></span><span class="mut" data-date></span></button>';
      h += '<div class="svd-bar__r">';
      h += '<button class="svd-cell" data-cell="notifications" data-letter="I"><span class="svd-badge">I</span>' + icon("bell") + '<span class="lbl acc tnum" data-unread></span></button>';
      h += '<button class="svd-cell" data-cell="dnd" data-letter="Z"><span class="svd-badge">Z</span>' + icon("bell-off") + "</button>";
      h += '<button class="svd-cell" data-cell="night" data-letter="L"><span class="svd-badge">L</span>' + icon("moon") + "</button>";
      h += '<button class="svd-cell" data-cell="awake" data-letter="E"><span class="svd-badge">E</span>' + icon("coffee") + "</button>";
      h += '<span class="svd-sep svd-full-only"></span>';
      h += '<button class="svd-cell svd-full-only" data-cell="shot" data-letter="S"><span class="svd-badge">S</span>' + icon("camera") + "</button>";
      h += '<span class="svd-sep svd-full-only"></span>';
      h += '<button class="svd-cell" data-cell="display" data-letter="D"><span class="svd-badge">D</span>' + icon("monitor") + "</button>";
      h += '<button class="svd-cell" data-cell="sound" data-letter="A"><span class="svd-badge">A</span><span data-vol-ic></span><span class="lbl tnum svd-full-only" data-vol></span></button>';
      h += '<button class="svd-cell" data-cell="bluetooth" data-letter="B"><span class="svd-badge">B</span>' + icon("bluetooth") + "</button>";
      h += '<button class="svd-cell" data-cell="wifi" data-letter="W"><span class="svd-badge">W</span><span data-wifi-ic></span><span class="lbl svd-full-only" data-ssid></span></button>';
      h += '<button class="svd-cell" data-cell="battery" data-letter="P" hidden><span class="svd-badge">P</span>' + icon("zap") + '<span class="lbl tnum" data-bat></span></button>';
      h += '<span class="svd-sep"></span>';
      h += '<button class="svd-cell" data-cell="power" data-letter="X" aria-label="' + esc(T("p_power")) + '">' + icon("power") + "</button>";
      h += "</div>";
      return h;
    }
    bar.innerHTML = cellHtml();
    Array.prototype.forEach.call(bar.querySelectorAll("[data-cell]"), function (c) { cells[c.getAttribute("data-cell")] = c; });
    var cellLabels = { calendar: "p_calendar", notifications: "p_notifications", dnd: "dnd", night: "night_light", awake: "keep_awake", shot: "screenshot", display: "p_display", sound: "p_sound", bluetooth: "p_bluetooth", wifi: "p_wifi", battery: "p_battery", project: "projects", focus: "focus_timer" };
    Object.keys(cellLabels).forEach(function (k) { if (cells[k]) cells[k].setAttribute("aria-label", T(cellLabels[k])); });
    bar.addEventListener("click", function (e) {
      var ws = e.target.closest("[data-ws]");
      if (ws) { closeOverlays(); goWs(+ws.getAttribute("data-ws")); return; }
      var c = e.target.closest("[data-cell]");
      if (!c) return;
      runCell(c.getAttribute("data-cell"), false);
    });
    function runCell(id, byKey) {
      S.barMode = false; root.classList.remove("is-barmode"); hideModeHint();
      if (id === "launch") toggleMenu();
      else if (id === "dnd") { S.dnd = !S.dnd; paintBar(); }
      else if (id === "night") { S.night = !S.night; root.classList.toggle("is-night", S.night); paintBar(); }
      else if (id === "awake") { S.awake = !S.awake; paintBar(); }
      else if (id === "shot") notSupported(T("screenshot"));
      else if (id === "project") toggleSwitcher();
      else if (id === "focus") toggleFocus();
      else togglePanel(id, byKey);
    }
    var fmtTime = function (d) { return fa ? new Intl.NumberFormat("fa-IR", { minimumIntegerDigits: 2 }).format(d.getHours()) + ":" + new Intl.NumberFormat("fa-IR", { minimumIntegerDigits: 2 }).format(d.getMinutes()) : String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
    var fmtDate = function (d) { return fa ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long" }).format(d) : new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(d).replace(",", ""); };
    function paintBar() {
      var wl = bar.querySelector("[data-wsl]");
      var max = 5;
      for (var n = 6; n <= 9; n++) if (wsUsed(n) || S.ws === n) max = n;
      var h = "";
      for (var i = 1; i <= max; i++) {
        var on = S.ws === i, used = wsUsed(i);
        h += '<button class="svd-wsb' + (on ? " is-on" : used ? " is-used" : "") + '" data-ws="' + i + '" aria-label="' + esc(T("workspace") + " " + i + (on ? ", " + T("current") : "")) + '">' + (fa ? new Intl.NumberFormat("fa-IR").format(i) : i) + "</button>";
      }
      wl.innerHTML = h;
      var d = new Date();
      bar.querySelector("[data-time]").textContent = fmtTime(d);
      bar.querySelector("[data-date]").textContent = fmtDate(d);
      ["calendar", "notifications", "display", "sound", "bluetooth", "wifi", "battery", "power"].forEach(function (k) { if (cells[k]) cells[k].classList.toggle("is-lit", S.panel && S.panel.id === k); });
      cells.launch.classList.toggle("is-lit", !!S.menu);
      cells.notifications.hidden = !(S.unread > 0 || S.barMode);
      bar.querySelector("[data-unread]").textContent = S.unread > 0 ? S.unread : "";
      cells.dnd.hidden = !(S.dnd || S.barMode); cells.dnd.classList.toggle("is-lit", S.dnd);
      cells.night.hidden = !(S.night || S.barMode); cells.night.classList.toggle("is-lit", S.night);
      cells.awake.hidden = !(S.awake || S.barMode); cells.awake.classList.toggle("is-lit", S.awake);
      var muted = S.muted || S.vol === 0;
      bar.querySelector("[data-vol-ic]").innerHTML = icon(muted ? "volume-x" : "volume");
      bar.querySelector("[data-vol]").textContent = muted ? "" : S.vol;
      bar.querySelector("[data-wifi-ic]").innerHTML = icon(S.wifi ? "wifi" : "wifi-off");
      bar.querySelector("[data-ssid]").textContent = S.wifi ? NETS[S.wifiNet].n : "";
      if (S.battery) { cells.battery.hidden = false; bar.querySelector("[data-bat]").textContent = S.barMode || S.battery.c ? S.battery.p : ""; }
      var running = S.focusEnds > Date.now();
      cells.focus.hidden = !running; bar.querySelector("[data-focus-sep]").hidden = !running;
      if (running) {
        var left = Math.round((S.focusEnds - Date.now()) / 1000);
        bar.querySelector("[data-focus-l]").textContent = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
        cells.focus.querySelector(".svd-focus-bar i").style.setProperty("--p", (100 - left / 15) + "%");
      }
      Array.prototype.forEach.call(bar.querySelectorAll("[data-cell]"), function (c, i) { c.classList.toggle("is-sel", S.barMode && S.barSel >= 0 && barCells()[S.barSel] === c); });
    }
    function barCells() { return Array.prototype.filter.call(bar.querySelectorAll("[data-letter]"), function (c) { return !c.hidden && c.offsetParent !== null; }); }
    var clockTimer = setInterval(function () { paintBar(); if (S.focusEnds && S.focusEnds <= Date.now()) { S.focusEnds = 0; notify("Simurvan", T("n_focus_s"), T("n_focus_b")); } }, 1000);
    function toggleFocus() { S.focusEnds = S.focusEnds > Date.now() ? 0 : Date.now() + 25 * 60 * 1000; paintBar(); }

    /* Bar mode (SUPER+X): every cell shows its letter. */
    var modeHint = null;
    function hideModeHint() { if (modeHint) { modeHint.remove(); modeHint = null; } }
    function toggleBarMode() {
      closeOverlays();
      S.barMode = !S.barMode; S.barSel = -1;
      root.classList.toggle("is-barmode", S.barMode);
      hideModeHint();
      if (S.barMode) {
        modeHint = el("div", "svd-modehint", [["A-Z", T("bm_letter")], ["\u2190\u2192", T("bm_move")], ["Enter", T("bm_run")], ["1-9", T("workspace")], ["Space", T("menu")], ["Esc", T("bm_leave")]].map(function (x) { return "<span><kbd>" + x[0] + "</kbd>" + esc(x[1]) + "</span>"; }).join(""));
        layer.appendChild(modeHint);
      }
      paintBar();
    }
    function barModeKey(e) {
      var k = e.key, all = barCells();
      if (k === "Escape") { toggleBarMode(); return; }
      if (k === "ArrowLeft" || k === "ArrowRight" || k === "Tab") { var st = (k === "ArrowLeft") !== fa ? -1 : 1; S.barSel = ((S.barSel < 0 ? (st > 0 ? -1 : all.length) : S.barSel) + st + all.length) % all.length; paintBar(); return; }
      if (k === "Enter") { var c = all[S.barSel]; if (c) runCell(c.getAttribute("data-cell"), true); return; }
      if (k === " ") { toggleBarMode(); toggleMenu(); return; }
      if (/^[1-9]$/.test(k)) { toggleBarMode(); goWs(+k); return; }
      if (k.length === 1) { var L = k.toUpperCase(); var hit = all.filter(function (x) { return x.getAttribute("data-letter") === L; })[0]; if (hit) runCell(hit.getAttribute("data-cell"), true); }
    }

    /* ---------------- Panels ---------------- */
    var NETS = [{ n: "Simurgh-5G", s: 3, lock: true }, { n: "Tehran Cafe", s: 2, lock: true }, { n: "Pardis Office", s: 2, lock: true }, { n: "Guest", s: 1, lock: false }];
    var PANELS = {
      wifi: { t: "p_wifi", ic: "wifi", keys: ["SUPER", "CTRL", "W"], foot: [["Enter", "f_connect"], ["Space", "f_toggle"], ["Esc", "f_close"]] },
      bluetooth: { t: "p_bluetooth", ic: "bluetooth", keys: ["SUPER", "CTRL", "B"], foot: [["Esc", "f_close"]] },
      sound: { t: "p_sound", ic: "volume", keys: ["SUPER", "CTRL", "A"], foot: [["\u2190\u2192", "f_level"], ["M", "f_mute"], ["Esc", "f_close"]] },
      display: { t: "p_display", ic: "sun", keys: ["SUPER", "CTRL", "D"], foot: [["\u2190\u2192", "f_brightness"], ["Space", "night_light"], ["Esc", "f_close"]] },
      battery: { t: "p_battery", ic: "zap", keys: ["SUPER", "CTRL", "P"], foot: [["\u2190\u2192", "f_mode"], ["Esc", "f_close"]] },
      calendar: { t: "p_calendar", ic: "calendar", keys: ["SUPER", "CTRL", "C"], foot: [["PgUp PgDn", "f_month"], ["T", "f_today"], ["Esc", "f_close"]] },
      media: { t: "p_media", ic: "music", keys: ["SUPER", "CTRL", "U"], foot: [["Esc", "f_close"]] },
      notifications: { t: "p_notifications", ic: "bell", keys: ["SUPER", "CTRL", "I"], foot: [["Space", "dnd"], ["C", "f_clear"], ["Esc", "f_close"]] },
      about: { t: "p_about", ic: "info", keys: ["SUPER", "CTRL", "O"], foot: [["D", "f_health"], ["Esc", "f_close"]] },
      updates: { t: "p_updates", ic: "download", keys: ["SUPER", "CTRL", "G"], foot: [["R", "f_check"], ["Esc", "f_close"]] },
      power: { t: "p_power", ic: "power", keys: ["SUPER", "CTRL", "Esc"], foot: [["L S O R P", "f_choose"], ["Enter", "f_choose"], ["Esc", "f_close"]] },
      keys: { t: "p_keys", ic: "keyboard", keys: ["SUPER", "/"], wide: true, foot: [["Type", "f_find"], ["Esc", "f_close"]] }
    };
    var pv = { sel: 0, month: 0, ask: "", checking: false };
    function panelBody(id) {
      var h = "";
      if (id === "wifi") {
        h += '<div class="svd-row" style="padding:0 2px">' + '<span>' + esc(T("p_wifi")) + '</span><span class="end"><span class="svd-tog' + (S.wifi ? " is-on" : "") + '"></span></span></div>';
        if (!S.wifi) return h + '<p class="svd-empty">' + esc(T("wifi_off")) + "</p>";
        h += '<p class="svd-sect">' + esc(T("networks")) + "<small>" + esc(T("sample")) + "</small></p>";
        NETS.forEach(function (n, i) {
          h += '<button class="svd-row' + (pv.sel === i ? " is-sel" : "") + '" data-net="' + i + '">' + icon("wifi") + "<span>" + esc(n.n) + '</span><span class="end">' + (S.wifiNet === i ? esc(T("connected")) + " " + icon("check") : n.lock ? icon("lock") : esc(T("open"))) + "</span></button>";
        });
      } else if (id === "bluetooth") {
        h += '<p class="svd-empty">' + esc(T("bt_none")) + '</p><p class="svd-note">' + esc(T("bt_note")) + "</p>";
      } else if (id === "sound") {
        var v = S.muted ? 0 : S.vol;
        h += '<p class="svd-sect">' + esc(T("speakers")) + "</p>";
        h += '<div class="svd-slider is-sel">' + icon(S.muted ? "volume-x" : "volume") + '<span class="svd-track" style="--v:' + v + '%"><i></i><b></b></span><span class="svd-val">' + (S.muted ? esc(T("muted")) : v + "%") + "</span></div>";
        h += '<button class="svd-row" data-act="mute">' + icon("volume-x") + "<span>" + esc(T("mute")) + '</span><span class="end"><span class="svd-tog' + (S.muted ? " is-on" : "") + '"></span></span></button>';
        h += '<p class="svd-note">' + esc(T("sound_note")) + "</p>";
      } else if (id === "display") {
        h += '<p class="svd-sect">' + esc(T("brightness")) + "</p>";
        h += '<div class="svd-slider is-sel">' + icon("sun") + '<span class="svd-track" style="--v:' + S.bright + '%"><i></i><b></b></span><span class="svd-val">' + S.bright + "%</span></div>";
        h += '<p class="svd-sect">' + esc(T("night_light")) + "</p>";
        h += '<button class="svd-row" data-act="night">' + icon("moon") + "<span>" + esc(T("warm")) + '<span class="sub">' + esc(T("warm_d")) + '</span></span><span class="end"><span class="svd-tog' + (S.night ? " is-on" : "") + '"></span></span></button>';
      } else if (id === "battery") {
        if (S.battery) h += '<p><span class="svd-big">' + S.battery.p + '</span> <span style="color:var(--c-muted)">%  ' + esc(S.battery.c ? T("charging") : T("on_battery")) + "</span></p>";
        else h += '<p class="svd-empty">' + esc(T("mains")) + "</p>";
        h += '<p class="svd-sect">' + esc(T("profile")) + '</p><div class="svd-seg">' + ["p_saver", "p_balanced", "p_perf"].map(function (k, i) { return '<button data-prof="' + i + '"' + (S.profile === i ? ' class="is-on"' : "") + ">" + esc(T(k)) + "</button>"; }).join("") + "</div>";
      } else if (id === "calendar") {
        var now = new Date();
        var d0 = new Date(now.getFullYear(), now.getMonth() + pv.month, 1);
        var title = new Intl.DateTimeFormat(fa ? "fa-IR" : "en-GB", { month: "long", year: "numeric" }).format(d0);
        var pt = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { month: "long", year: "numeric" }).format(d0);
        h += '<p class="svd-sect">' + esc(title) + "<small>" + esc(pt) + "</small></p>";
        h += '<div class="svd-cal">' + (fa ? ["\u062f", "\u0633", "\u0686", "\u067e", "\u062c", "\u0634", "\u06cc"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]).map(function (x) { return '<span class="h">' + x + "</span>"; }).join("");
        var start = (d0.getDay() + 6) % 7;
        var day = new Date(d0); day.setDate(1 - start);
        var pd = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { day: "numeric" });
        for (var i = 0; i < 42; i++) {
          var other = day.getMonth() !== d0.getMonth();
          var today = day.toDateString() === now.toDateString();
          h += '<span class="' + (other ? "o" : "d") + (today ? " today" : "") + '">' + (fa ? new Intl.NumberFormat("fa-IR").format(day.getDate()) : day.getDate()) + "<small>" + pd.format(day) + "</small></span>";
          day.setDate(day.getDate() + 1);
        }
        h += "</div>";
      } else if (id === "media") {
        h += '<p class="svd-empty">' + esc(T("media_none")) + "</p>";
      } else if (id === "notifications") {
        h += '<button class="svd-row" data-act="dnd">' + icon("bell-off") + "<span>" + esc(T("dnd")) + '</span><span class="end"><span class="svd-tog' + (S.dnd ? " is-on" : "") + '"></span></span></button>';
        if (!S.notifs.length) h += '<p class="svd-empty">' + esc(T("n_none")) + "</p>";
        S.notifs.slice().reverse().forEach(function (n) { h += '<div class="svd-row">' + icon("bell") + "<span>" + esc(n.s) + '<span class="sub">' + esc(n.app + ": " + n.b) + "</span></span></div>"; });
      } else if (id === "about") {
        h += '<dl class="svd-kv"><dt>' + esc(T("a_system")) + "</dt><dd>Simurvan</dd><dt>" + esc(T("a_version")) + "</dt><dd>v0.1.0-alpha.1</dd><dt>" + esc(T("a_here")) + "</dt><dd>" + esc(T("a_browser")) + "</dd><dt>" + esc(T("a_screen")) + "</dt><dd>" + screen.width + " \u00d7 " + screen.height + "</dd><dt>" + esc(T("a_cores")) + "</dt><dd>" + (navigator.hardwareConcurrency || "?") + "</dd></dl>";
        h += '<button class="svd-row" data-act="health">' + icon("heart") + "<span>" + esc(T("f_health")) + '</span><span class="end">D</span></button>';
      } else if (id === "updates") {
        h += '<div class="svd-row" style="padding:0 2px">' + icon(pv.checking ? "refresh" : "check") + "<span>" + esc(pv.checking ? T("checking") : T("up_to_date")) + "</span></div>";
        h += '<p class="svd-sect">' + esc(T("earlier")) + "<small>" + esc(T("sample")) + "</small></p>";
        [["3", "2026-12-18 21:43", "after"], ["2", "2026-12-18 21:40", "before"], ["1", "2026-12-15 09:12", "Simurvan as installed"]].forEach(function (r, i) {
          h += '<div class="svd-row' + (pv.sel === i ? " is-sel" : "") + '">' + icon("history") + "<span>" + esc(r[1]) + '<span class="sub">#' + r[0] + "  " + esc(r[2]) + "</span></span></div>";
        });
      } else if (id === "power") {
        var acts = [["lock", "lock", "L"], ["suspend", "moon", "S"], ["logout", "log-out", "O"], ["reboot", "rotate", "R"], ["poweroff", "power", "P"]];
        h += '<p class="svd-sect">' + esc(T("session")) + '</p><div class="svd-pw">' + acts.map(function (a, i) {
          return '<button data-pw="' + a[0] + '" class="' + (a[0] === "poweroff" ? "is-danger" : "") + (pv.sel === i ? " is-sel" : "") + (pv.ask === a[0] ? " is-ask" : "") + '">' + icon(a[1]) + esc(pv.ask === a[0] ? T("again") : T("pw_" + a[0])) + "</button>";
        }).join("") + "</div>";
      } else if (id === "keys") {
        h += '<label class="svd-keys__find">' + icon("search") + '<input data-keys-find placeholder="' + esc(T("find_key")) + '" aria-label="' + esc(T("find_key")) + '"></label>';
        h += '<p class="svd-keys__legend">' + caps(["SUPER"], true) + " " + esc(S.locked ? T("super_real") : T("super_alt")) + "</p>";
        h += '<div class="svd-keys__grid" data-keys-grid></div>';
      }
      return h;
    }
    var SKIPPED = { "project.new": 1, "project.previous": 1, "project.save": 1, "clipboard.history": 1, "screenshot.region": 1, "screen.record": 1, "panel.keyboard": 1, "panel.time": 1, "panel.firmware": 1 };
    function keysGrid(q) {
      q = (q || "").toLowerCase();
      var KT = T("keys_does"); if (typeof KT !== "object") KT = null;
      return (OS.key_tables || []).map(function (sec) {
        var rows = sec.rows.filter(function (r) { var d = (KT && KT[r.id]) || r.short; return !q || d.toLowerCase().indexOf(q) >= 0 || r.chord.toLowerCase().indexOf(q) >= 0; });
        if (!rows.length) return "";
        return "<h3>" + esc(T("ks_" + sec.title.replace(/\s.*/, "").toLowerCase()) || sec.title) + "</h3>" + rows.map(function (r) {
          var parts = r.chord.split("+").map(function (p) { return p === "H/J/K/L" ? "H J K L" : p === "1..9" ? "1-9" : p === "grave" ? "`" : p === "Escape" ? "Esc" : p; });
          var off = SKIPPED[r.id] || r.planned;
          var d = (KT && KT[r.id]) || r.short;
          return '<div class="svd-keys__row' + (off ? " is-off" : "") + '"><span class="w">' + esc(d) + (off ? " <small>" + esc(r.planned ? T("planned") : T("not_in_demo")) + "</small>" : "") + "</span>" + caps(parts, true) + "</div>";
        }).join("");
      }).join("");
    }
    function anchorX(id) {
      var c = cells[id];
      if (!c || c.hidden || c.offsetParent === null) return -1;
      var r = c.getBoundingClientRect(), rr = root.getBoundingClientRect();
      return r.left - rr.left + r.width / 2;
    }
    function renderPanel() {
      var p = S.panel;
      if (!p) return;
      var def = PANELS[p.id];
      p.el.querySelector(".svd-panel__body").innerHTML = panelBody(p.id);
      if (p.id === "keys") {
        var f = p.el.querySelector("[data-keys-find]");
        f.value = p.q || "";
        p.el.querySelector("[data-keys-grid]").innerHTML = keysGrid(p.q);
        f.addEventListener("input", function () { p.q = f.value; p.el.querySelector("[data-keys-grid]").innerHTML = keysGrid(p.q); });
        setTimeout(function () { f.focus(); }, 0);
      }
      var w = p.el.offsetWidth, x = anchorX(p.id);
      var left = x < 0 ? (W() - w) / 2 : x - w / 2;
      p.el.style.left = Math.round(clamp(left, 8, W() - w - 8)) + "px";
      if (S.barTop) { p.el.style.bottom = "auto"; p.el.style.top = (barH() + 8) + "px"; }
      if (def.wide && x < 0) { p.el.style.bottom = "auto"; p.el.style.top = Math.max(16, Math.round((H() - barH() - p.el.offsetHeight) / 2)) + "px"; }
      paintBar();
    }
    function togglePanel(id, byKey) {
      if (S.panel && S.panel.id === id) { closePanel(); return; }
      closeOverlays();
      var def = PANELS[id];
      if (!def) return;
      pv = { sel: 0, month: 0, ask: "", checking: false };
      var pe = el("section", "svd-panel" + (def.wide ? " is-wide" : ""));
      pe.setAttribute("role", "dialog");
      pe.setAttribute("aria-label", T(def.t));
      pe.innerHTML = '<div class="svd-panel__head">' + icon(def.ic) + "<h2>" + esc(T(def.t)) + "</h2>" + caps(def.keys, true) + '</div><div class="svd-panel__body"></div>' +
        '<div class="svd-panel__foot"' + (byKey || def.wide ? "" : " hidden") + ">" + def.foot.map(function (f) { return "<span><kbd>" + esc(f[0]) + "</kbd>" + esc(T(f[1])) + "</span>"; }).join("") + "</div>";
      layer.appendChild(pe);
      S.panel = { id: id, el: pe, q: "" };
      pe.addEventListener("click", function (e) { panelClick(e); });
      renderPanel();
      say(T(def.t));
    }
    function closePanel() { if (!S.panel) return; S.panel.el.remove(); S.panel = null; paintBar(); refocus(); }
    function panelClick(e) {
      var t = e.target, id = S.panel.id, x;
      if ((x = t.closest("[data-net]"))) { pv.sel = +x.getAttribute("data-net"); S.wifiNet = pv.sel; }
      else if ((x = t.closest("[data-prof]"))) S.profile = +x.getAttribute("data-prof");
      else if ((x = t.closest("[data-pw]"))) { power(x.getAttribute("data-pw")); return; }
      else if ((x = t.closest("[data-act]"))) { var a = x.getAttribute("data-act"); if (a === "mute") setVol(S.vol, !S.muted); if (a === "night") { S.night = !S.night; root.classList.toggle("is-night", S.night); } if (a === "dnd") S.dnd = !S.dnd; if (a === "health") { closePanel(); openWin("term").run("simurvan doctor"); return; } }
      else if (id === "wifi" && t.closest(".svd-tog")) S.wifi = !S.wifi;
      else if (t.closest(".svd-track")) {
        var tr = t.closest(".svd-track").getBoundingClientRect();
        var v = clamp(Math.round(((fa ? tr.right - e.clientX : e.clientX - tr.left) / tr.width) * 100), 0, 100);
        if (id === "sound") setVol(v, false); else if (id === "display") setBright(v);
      } else return;
      renderPanel(); paintBar();
    }
    function panelKey(e) {
      var id = S.panel.id, k = e.key;
      var fwd = fa ? "ArrowLeft" : "ArrowRight", back = fa ? "ArrowRight" : "ArrowLeft";
      S.panel.el.querySelector(".svd-panel__foot").hidden = false;
      if (k === "Escape") { closePanel(); return; }
      if (id === "keys") return;
      if (id === "wifi") {
        if (k === "ArrowDown") pv.sel = Math.min(NETS.length - 1, pv.sel + 1);
        else if (k === "ArrowUp") pv.sel = Math.max(0, pv.sel - 1);
        else if (k === "Enter") S.wifiNet = pv.sel;
        else if (k === " ") S.wifi = !S.wifi;
      } else if (id === "sound") {
        if (k === fwd) setVol(S.vol + 5, false); else if (k === back) setVol(S.vol - 5, false); else if (k === "m" || k === "M") setVol(S.vol, !S.muted);
      } else if (id === "display") {
        if (k === fwd) setBright(S.bright + 5); else if (k === back) setBright(S.bright - 5); else if (k === " ") { S.night = !S.night; root.classList.toggle("is-night", S.night); }
      } else if (id === "battery") {
        if (k === fwd) S.profile = Math.min(2, S.profile + 1); else if (k === back) S.profile = Math.max(0, S.profile - 1);
      } else if (id === "calendar") {
        if (k === "PageDown" || k === fwd) pv.month++; else if (k === "PageUp" || k === back) pv.month--; else if (k === "t" || k === "T") pv.month = 0;
      } else if (id === "notifications") {
        if (k === " ") S.dnd = !S.dnd; else if (k === "c" || k === "C") { S.notifs = []; S.unread = 0; }
      } else if (id === "about") {
        if (k === "d" || k === "D") { closePanel(); openWin("term").run("simurvan doctor"); return; }
      } else if (id === "updates") {
        if (k === "r" || k === "R") { pv.checking = true; setTimeout(function () { pv.checking = false; if (S.panel && S.panel.id === "updates") renderPanel(); }, motionless ? 50 : 1100); }
        else if (k === "ArrowDown") pv.sel = Math.min(2, pv.sel + 1); else if (k === "ArrowUp") pv.sel = Math.max(0, pv.sel - 1);
      } else if (id === "power") {
        var order = ["lock", "suspend", "logout", "reboot", "poweroff"];
        var map = { l: "lock", s: "suspend", o: "logout", r: "reboot", p: "poweroff" };
        if (map[k.toLowerCase()]) { power(map[k.toLowerCase()]); return; }
        if (k === fwd || k === "ArrowDown") pv.sel = Math.min(4, pv.sel + 1);
        else if (k === back || k === "ArrowUp") pv.sel = Math.max(0, pv.sel - 1);
        else if (k === "Enter") { power(order[pv.sel]); return; }
      } else return;
      renderPanel(); paintBar();
    }
    function setVol(v, muted) {
      S.vol = clamp(v, 0, 100); S.muted = muted;
      showOsd(S.muted ? "volume-x" : "volume", T("volume"), S.muted ? T("muted") : S.vol + "%", S.muted ? 0 : S.vol);
      paintBar();
    }
    function setBright(v) {
      S.bright = clamp(v, 5, 100);
      dim.style.setProperty("--svd-dim", ((100 - S.bright) / 100 * 0.55).toFixed(3));
      showOsd("sun", T("brightness"), S.bright + "%", S.bright);
    }
    var osdTimer = 0;
    function showOsd(ic, title, value, level) {
      osd.querySelector("svg path").setAttribute("d", ICONS[ic] || "");
      osd.querySelector("b").textContent = title;
      osd.querySelector("span").textContent = value;
      osd.querySelector("i").style.setProperty("--v", level + "%");
      osd.classList.add("is-on");
      clearTimeout(osdTimer);
      osdTimer = setTimeout(function () { osd.classList.remove("is-on"); }, 1500);
    }

    /* ---------------- Notifications ---------------- */
    function notify(app, summary, body) {
      S.notifs.push({ app: app, s: summary, b: body });
      if (S.dnd) { S.unread++; paintBar(); return; }
      var tEl = el("div", "svd-toast");
      tEl.setAttribute("role", "status");
      tEl.innerHTML = '<span class="svd-toast__mark">' + BIRD + '</span><div class="svd-toast__b"><p class="svd-toast__top"><span>' + esc(app) + '</span><span class="ago">' + esc(T("now")) + '</span><button aria-label="' + esc(T("f_close")) + '">' + icon("x") + '</button></p><p class="svd-toast__s">' + esc(summary) + '</p><p class="svd-toast__x">' + esc(body) + '</p></div><span class="svd-toast__life" style="--life:6s"></span>';
      toasts.appendChild(tEl);
      var gone = function () { tEl.classList.add("is-gone"); setTimeout(function () { tEl.remove(); }, 130); };
      tEl.querySelector("button").addEventListener("click", gone);
      setTimeout(gone, 6000);
    }
    function notSupported(what, planned) { notify("Simurvan", what, T(planned ? "planned_long" : "not_in_demo_long")); }

    /* ---------------- The Simurvan menu ---------------- */
    var ACTIONS = (DATA.actions || []).filter(function (a) { return a.group && a.title; });
    // simurvan here (ADR 0219): the folder of the terminal or Files window in
    // front, anything else the home folder.
    function hereDir() { var f = focused(); return f && f.term ? f.term.cwd : f && f.files ? f.files.cwd : null; }
    var APPS = [{ id: "app:terminal", title: T("app_terminal"), icon: "terminal" }, { id: "app:files", title: T("app_files"), icon: "folder" }, { id: "app:browser", title: T("app_browser"), icon: "globe" }, { id: "app:editor", title: T("app_editor"), icon: "code" }];
    var actionKey = {};
    (DATA.actions || []).forEach(function (a) { if (a.key) actionKey[a.id] = a.key; });
    function actTitle(a) { var tr = T("actions"); return (tr && typeof tr === "object" && tr[a.id]) || a.title; }
    function greeting() { var h = new Date().getHours(); return T(h >= 5 && h < 12 ? "greet_morning" : h >= 12 && h < 17 ? "greet_afternoon" : h >= 17 && h < 22 ? "greet_evening" : "greet_night"); }
    function evalSum(q) {
      var s = q.replace(/\s+/g, "").replace(/,/g, ".");
      var m = /^(\d+(?:\.\d+)?)%of(\d+(?:\.\d+)?)$/i.exec(s);
      if (m) return +(m[1] * m[2] / 100).toFixed(10);
      if (!/^[\d.+\-*/()%]+$/.test(s) || !/\d/.test(s) || !/[+\-*/%]/.test(s.slice(1))) return null;
      try { var v = Function("return (" + s.replace(/(\d+(?:\.\d+)?)%/g, "($1/100)") + ")")(); return isFinite(v) ? +v.toFixed(10) : null; } catch (e) { return null; }
    }
    function match(q, title) {
      var t = title.toLowerCase(), qq = q.toLowerCase(), at = t.indexOf(qq);
      if (at >= 0) return { score: at === 0 ? 0 : 1, html: esc(title.slice(0, at)) + "<mark>" + esc(title.slice(at, at + q.length)) + "</mark>" + esc(title.slice(at + q.length)) };
      var i = 0, out = "", hit = 0;
      for (var j = 0; j < title.length; j++) { if (i < qq.length && t[j] === qq[i]) { out += "<mark>" + esc(title[j]) + "</mark>"; i++; hit++; } else out += esc(title[j]); }
      return i === qq.length ? { score: 3, html: out } : null;
    }
    function menuRows(m) {
      var q = m.q.trim(), rows = [];
      if (!q) {
        var tab = (OS.tabs || []).filter(function (x) { return x.id === m.tab; })[0];
        if (!tab || m.tab === "apps") return null;
        tab.groups.forEach(function (g) {
          var items = ACTIONS.filter(function (a) { return a.group === g; });
          if (!items.length) return;
          if (tab.groups.length > 1) rows.push({ hdr: T("grp_" + g), n: items.length });
          items.forEach(function (a) { rows.push({ a: a, html: esc(actTitle(a)) }); });
        });
        return rows;
      }
      var sum = evalSum(q);
      if (sum !== null) rows.push({ sum: sum });
      var hitsA = APPS.map(function (a) { var mm = match(q, a.title); return mm ? { a: a, html: mm.html, s: mm.score } : null; }).filter(Boolean);
      if (hitsA.length) { rows.push({ hdr: T("grp_apps"), n: hitsA.length }); hitsA.forEach(function (r) { rows.push(r); }); }
      var groups = {};
      ACTIONS.forEach(function (a) {
        var mm = match(q, actTitle(a)) || (a.words && a.words.toLowerCase().indexOf(q.toLowerCase()) >= 0 ? { score: 4, html: esc(actTitle(a)) } : null);
        if (!mm) return;
        (groups[a.group] = groups[a.group] || []).push({ a: a, html: mm.html, s: mm.score });
      });
      ["setup", "style", "switches", "tools", "update", "projects", "install", "system"].forEach(function (g) {
        if (!groups[g]) return;
        groups[g].sort(function (x, y) { return x.s - y.s; });
        rows.push({ hdr: T("grp_" + g), n: groups[g].length });
        groups[g].forEach(function (r) { rows.push(r); });
      });
      return rows;
    }
    function renderMenu() {
      var m = S.menu;
      if (!m) return;
      var tabs = m.el.querySelector(".svd-tabs");
      tabs.innerHTML = (OS.tabs || []).map(function (t) { return '<button class="svd-tab' + (m.tab === t.id ? " is-on" : "") + '" data-tab="' + t.id + '" role="tab" aria-selected="' + (m.tab === t.id) + '">' + icon(t.icon) + "<span>" + esc(T("tab_" + t.id)) + "</span></button>"; }).join("");
      var tabTitle = T("tab_" + m.tab);
      m.el.querySelector(".svd-greet").textContent = m.tab === "apps" ? greeting() : tabTitle;
      m.el.querySelector(".svd-day").textContent = m.tab === "apps" ? new Intl.DateTimeFormat(fa ? "fa-IR-u-ca-persian" : "en-GB", { weekday: "long", day: "numeric", month: "long" }).format(new Date()).replace(",", "") : "\u00a0";
      m.el.querySelector(".svd-pill").classList.toggle("is-typing", !!m.q);
      var body = m.el.querySelector(".svd-mbody");
      var rows = menuRows(m);
      m.rows = rows;
      var count = rows ? rows.filter(function (r) { return !r.hdr; }).length : 0;
      m.el.querySelector(".svd-pill small").textContent = m.q && count ? count : "";
      if (!rows) {
        var th = byId[S.wear || S.theme];
        var tiles = [{ id: "wifi", ic: S.wifi ? "wifi" : "wifi-off", t: T("p_wifi"), s: S.wifi ? NETS[S.wifiNet].n : T("off") }, { id: "sound", ic: "volume", t: T("p_sound"), s: (S.muted ? T("muted") : S.vol + "%"), wide: true }, { id: "theme", ic: "brush", t: T("theme"), s: opts.themeName(th.id) }];
        if (S.battery) tiles.push({ id: "battery", ic: "zap", t: T("p_battery"), s: S.battery.p + "%" });
        m.tiles = tiles;
        body.innerHTML = '<div class="svd-home"><div class="svd-apps">' + APPS.concat([{ id: "all", title: T("all_apps"), icon: "layout-grid" }]).map(function (a, i) { return '<button class="svd-app' + (m.home === i ? " is-sel" : "") + '" data-home="' + i + '"><span class="svd-app__plate">' + icon(a.icon) + "</span><span>" + esc(a.title) + "</span></button>"; }).join("") +
          '</div><div class="svd-hr"></div><div class="svd-tiles">' + tiles.map(function (t, i) { var at = 5 + i; return '<button class="svd-tile' + (t.wide ? " is-wide" : "") + (m.home === at ? " is-sel" : "") + '" data-home="' + at + '">' + icon(t.ic) + "<span><b>" + esc(t.t) + "</b><small>" + esc(t.s) + "</small></span>" + (t.id === "sound" ? '<span class="svd-track" style="--v:' + (S.muted ? 0 : S.vol) + '%"><i></i><b></b></span>' : "") + "</button>"; }).join("") + "</div></div>";
        return;
      }
      if (!rows.length) { body.innerHTML = '<div class="svd-none"><b>' + esc(T("nothing").replace("{x}", m.q)) + "</b><span>" + esc(T("nothing_hint")) + "</span></div>"; return; }
      if (m.sel < 0 || !rows[m.sel] || rows[m.sel].hdr) { m.sel = rows.findIndex(function (r) { return !r.hdr; }); }
      body.innerHTML = '<div class="svd-list" role="listbox">' + rows.map(function (r, i) {
        if (r.hdr) return '<p class="svd-hdr">' + esc(r.hdr) + " <small>" + r.n + "</small></p>";
        if (r.sum !== undefined) return '<button class="svd-res is-sum' + (m.sel === i ? " is-sel" : "") + '" data-row="' + i + '" role="option"><span class="svd-res__ic">' + icon("calculator") + '</span><span class="svd-res__t">= ' + esc(String(r.sum)) + '</span><span class="svd-res__h">' + esc(T("enter_copies")) + "</span></button>";
        var a = r.a, key = actionKey[a.id];
        return '<button class="svd-res' + (m.sel === i ? " is-sel" : "") + '" data-row="' + i + '" role="option" aria-selected="' + (m.sel === i) + '"><span class="svd-res__ic">' + icon(a.icon || "app-window") + '</span><span class="svd-res__t">' + r.html + '</span><span class="svd-res__h">' + (key ? caps(key, true) : esc(a.id.indexOf("panel:") === 0 ? T("kind_panel") : a.id.indexOf("app:") === 0 ? T("kind_app") : T("kind_shell"))) + "</span></button>";
      }).join("") + "</div>";
      var sel = body.querySelector(".is-sel"); if (sel) sel.scrollIntoView({ block: "nearest" });
    }
    function toggleMenu() {
      if (S.menu) { closeMenu(); return; }
      closeOverlays();
      var me = el("div", "svd-menu");
      me.innerHTML = '<div class="svd-card" role="dialog" aria-label="' + esc(T("menu")) + '"><div class="svd-tabs" role="tablist"></div><div class="svd-mc"><div class="svd-head"><p class="svd-greet"></p><p class="svd-day"></p><label class="svd-pill">' + icon("search") + '<input type="text" aria-label="' + esc(T("search_ph")) + '" placeholder="' + esc(T("search_ph")) + '"><small></small></label></div><div class="svd-mbody"></div></div></div>';
      layer.appendChild(me);
      S.menu = { el: me, tab: "apps", q: "", sel: -1, home: 0 };
      var input = me.querySelector("input");
      input.addEventListener("input", function () { S.menu.q = input.value; S.menu.sel = -1; renderMenu(); });
      me.addEventListener("mousedown", function (e) { if (e.target === me) closeMenu(); });
      me.addEventListener("click", function (e) {
        var t = e.target.closest("[data-tab]"); if (t) { S.menu.tab = t.getAttribute("data-tab"); S.menu.q = ""; input.value = ""; renderMenu(); input.focus(); return; }
        var r = e.target.closest("[data-row]"); if (r) { runRow(S.menu.rows[+r.getAttribute("data-row")]); return; }
        var h = e.target.closest("[data-home]"); if (h) { S.menu.home = +h.getAttribute("data-home"); runHome(); }
      });
      renderMenu();
      paintBar();
      setTimeout(function () { input.focus(); }, 0);
    }
    function closeMenu() { if (!S.menu) return; S.menu.el.remove(); S.menu = null; paintBar(); refocus(); }
    function runHome() {
      var m = S.menu, i = m.home;
      if (i < 4) { closeMenu(); runAction(APPS[i].id); return; }
      if (i === 4) { m.q = ""; m.tab = "apps"; var inp = m.el.querySelector("input"); inp.value = ""; m.allApps = true; m.q = ""; renderAll(); return; }
      var t = m.tiles[i - 5];
      if (!t) return;
      closeMenu();
      if (t.id === "theme") openRoom(); else togglePanel(t.id, true);
    }
    function renderAll() {
      var m = S.menu, body = m.el.querySelector(".svd-mbody");
      m.rows = APPS.map(function (a) { return { a: a, html: esc(a.title) }; });
      m.sel = 0;
      m.el.querySelector(".svd-greet").textContent = T("all_apps");
      body.innerHTML = '<div class="svd-list">' + m.rows.map(function (r, i) { return '<button class="svd-res' + (i === 0 ? " is-sel" : "") + '" data-row="' + i + '"><span class="svd-res__ic">' + icon(r.a.icon) + '</span><span class="svd-res__t">' + r.html + "</span></button>"; }).join("") + "</div>";
    }
    function runRow(r) {
      if (!r || r.hdr) return;
      if (r.sum !== undefined) { if (navigator.clipboard) navigator.clipboard.writeText(String(r.sum)).catch(function () {}); closeMenu(); notify("Simurvan", "= " + r.sum, T("copied")); return; }
      closeMenu();
      runAction(r.a.id);
    }
    function menuKey(e) {
      var m = S.menu, k = e.key;
      if (e.ctrlKey && k === "Tab") { e.preventDefault(); var ts = OS.tabs.map(function (x) { return x.id; }); m.tab = ts[(ts.indexOf(m.tab) + (e.shiftKey ? -1 : 1) + ts.length) % ts.length]; m.q = ""; m.el.querySelector("input").value = ""; m.allApps = false; renderMenu(); return true; }
      if (k === "Escape") {
        e.preventDefault();
        var inp = m.el.querySelector("input");
        if (m.q) { m.q = ""; inp.value = ""; renderMenu(); }
        else if (m.allApps) { m.allApps = false; renderMenu(); }
        else if (m.tab !== "apps") { m.tab = "apps"; renderMenu(); }
        else closeMenu();
        return true;
      }
      var dg = /^Digit([1-6])$/.exec(e.code || "");
      if (e.altKey && dg && !m.q) { e.preventDefault(); m.home = +dg[1] - 1; if (m.home < 4) runHome(); return true; }
      var rows = m.rows;
      if (!rows && !m.allApps) {
        var a = 5, b = m.tiles.length, n = a + b, i = m.home, inA = i < a;
        var left = fa ? "ArrowRight" : "ArrowLeft", right = fa ? "ArrowLeft" : "ArrowRight";
        if (k === left) m.home = Math.max(inA ? 0 : a, i - 1);
        else if (k === right) { if (m.tiles[i - a] && m.tiles[i - a].id === "sound") { setVol(S.vol + 5, false); } else m.home = Math.min(inA ? a - 1 : n - 1, i + 1); }
        else if (k === "ArrowDown" && inA) m.home = a + Math.min(b - 1, Math.round((i + 0.5) * b / a - 0.5));
        else if (k === "ArrowUp" && !inA) m.home = Math.min(a - 1, Math.round((i - a + 0.5) * a / b - 0.5));
        else if (k === "Enter") { e.preventDefault(); runHome(); return true; }
        else return false;
        if (k === left && m.tiles[i - a] && m.tiles[i - a].id === "sound" && i - a >= 0) { m.home = i; setVol(S.vol - 5, false); }
        e.preventDefault(); renderMenu(); return true;
      }
      var list = m.rows;
      var step = function (d) { var j = m.sel; do { j += d; } while (list[j] && list[j].hdr); if (list[j]) m.sel = j; };
      if (k === "ArrowDown" || k === "Tab" || (e.ctrlKey && k === "j")) step(1);
      else if (k === "ArrowUp" || (e.ctrlKey && k === "k")) step(-1);
      else if (k === "Enter") { e.preventDefault(); runRow(list[m.sel]); return true; }
      else return false;
      e.preventDefault();
      if (m.allApps) { Array.prototype.forEach.call(m.el.querySelectorAll(".svd-res"), function (x, i) { x.classList.toggle("is-sel", i === m.sel); }); return true; }
      renderMenu(); return true;
    }

    /* What each action does here. */
    function runAction(id) {
      var map = {
        "shell:launcher": toggleMenu,
        "app:terminal": function () { openWin("term", hereDir()); },
        "app:files": function () { openWin("files", hereDir()); },
        "app:browser": function () { notify(T("app_browser"), T("n_browser_s"), T("n_browser_b")); },
        "app:editor": function () { openWin("edit"); },
        "shell:projects": toggleSwitcher,
        "window:close": function () { closeWin(); },
        "window:fullscreen": toggleFull,
        "window:float": toggleFloat,
        "window:last": function () { if (S.lastWin && S.wins[S.lastWin] && S.wins[S.lastWin].ws === S.ws) focusWin(S.lastWin); },
        "shell:barmode": toggleBarMode,
        "shell:themes": openRoom,
        "shell:focus": toggleFocus,
        "toggle:dnd": function () { S.dnd = !S.dnd; paintBar(); },
        "toggle:night": function () { S.night = !S.night; root.classList.toggle("is-night", S.night); paintBar(); },
        "toggle:awake": function () { S.awake = !S.awake; paintBar(); },
        "toggle:mic": function () { showOsd("mic-off", T("microphone"), T("muted"), -1); },
        "sys:doctor": function () { openWin("term").run("simurvan doctor"); },
        "shell:earlier": function () { togglePanel("updates", true); },
        "shell:bartop": function () { setBarEdge(true); },
        "shell:barbottom": function () { setBarEdge(false); },
        "power:lock": function () { power("lock"); },
        "power:suspend": function () { power("suspend"); },
        "power:logout": function () { power("logout", true); },
        "power:reboot": function () { power("reboot", true); },
        "power:poweroff": function () { power("poweroff", true); }
      };
      if (map[id]) { map[id](); return; }
      if (id.indexOf("panel:") === 0) { var p = id.slice(6); if (PANELS[p]) { togglePanel(p, true); return; } }
      var a = (DATA.actions || []).filter(function (x) { return x.id === id; })[0];
      notSupported(a ? actTitle(a) : id);
    }
    function setBarEdge(top) {
      S.barTop = top;
      root.classList.toggle("is-bartop", top);
      bar.style.bottom = top ? "auto" : ""; bar.style.top = top ? "0" : "";
      bar.style.boxShadow = top ? "inset 0 -1px 0 var(--c-border)" : "";
      toasts.style.bottom = top ? "auto" : ""; toasts.style.top = top ? (barH() + 8) + "px" : "";
      osd.style.bottom = top ? "auto" : ""; osd.style.top = top ? (barH() + 16) + "px" : "";
      Object.keys(S.spaces).forEach(function (n) { layout(+n); });
    }

    /* The project switcher (SUPER+P): the rail opens. */
    function toggleSwitcher() {
      if (S.switcher) { S.switcher.remove(); S.switcher = null; refocus(); return; }
      closeOverlays();
      var p = el("section", "svd-panel");
      p.style.left = "16px"; p.style.bottom = "auto"; p.style.top = "50%"; p.style.transform = "translateY(-50%)"; p.style.width = "300px";
      p.innerHTML = '<div class="svd-panel__head">' + icon("folder") + "<h2>" + esc(T("projects")) + "</h2>" + caps(["SUPER", "P"], true) + '</div><div class="svd-panel__body"><button class="svd-row is-sel" data-proj>' + icon("code") + '<span>simurvan<span class="sub">~/code/simurvan</span></span><span class="end">main</span></button></div>';
      layer.appendChild(p);
      S.switcher = p;
      p.addEventListener("click", function (e) { if (e.target.closest("[data-proj]")) { toggleSwitcher(); openWin("term", HOME + "/code/simurvan"); } });
    }

    /* ---------------- The Themes room ---------------- */
    function openRoom() {
      closeOverlays();
      var ids = themes.map(function (x) { return x.id; });
      var r = el("div", "svd-room");
      r.setAttribute("role", "dialog");
      r.setAttribute("aria-label", T("themes_room"));
      r.innerHTML = '<p class="svd-room__label">' + esc(T("themes")) + '</p><div class="svd-room__row"><div class="svd-room__track">' + ids.map(function (id) {
        var th = byId[id];
        return '<button class="svd-tc" data-tc="' + id + '" aria-label="' + esc(opts.themeName(id)) + '"><span class="svd-tc__d" data-theme="' + id + '" style="--twall:' + esc(wallCss(th.wallpaper, 480)) + '"><i class="svd-tc__w1"></i><i class="svd-tc__w2"></i><i class="svd-tc__b"></i></span><span class="svd-tc__n">' + esc(opts.themeName(id)) + "</span></button>";
      }).join("") + '</div></div><p class="svd-room__name"></p><p class="svd-room__desc"></p><div class="svd-acc">' + (OS.accents || []).map(function (a) { return '<button data-acc="' + a.id + '" aria-label="' + esc(T("accent")) + ": " + esc(a.title) + '"></button>'; }).join("") +
        '</div><div class="svd-room__keys">' + [["\u2190\u2192", T("rk_try")], ["Enter", T("rk_keep")], ["Tab", T("accent")], ["Esc", T("rk_back")]].map(function (x) { return "<span><b>" + x[0] + "</b>" + esc(x[1]) + "</span>"; }).join("") + '</div><p class="svd-room__own">' + esc(T("room_own")) + " simurvan theme new &lt;name&gt;</p>";
      layer.appendChild(r);
      S.room = { el: r, at: Math.max(0, ids.indexOf(S.theme)), zone: "themes", acc: 0, ids: ids };
      r.addEventListener("click", function (e) {
        var b = e.target.closest("[data-tc]");
        if (b) { var i = ids.indexOf(b.getAttribute("data-tc")); if (i === S.room.at) { keepRoom(); } else { S.room.at = i; paintRoom(); } return; }
        var a = e.target.closest("[data-acc]");
        if (a) { S.room.zone = "accents"; S.room.acc = Array.prototype.indexOf.call(a.parentNode.children, a); chooseAccent(); paintRoom(); }
      });
      paintRoom();
    }
    function chooseAccent() {
      var a = (OS.accents || [])[S.room.acc];
      if (!a) return;
      var th = byId[S.room.ids[S.room.at]];
      S.accent = a.id === "theme" ? null : (th.variant === "light" ? a.light : a.dark);
      if (S.accent) root.style.setProperty("--c-accent", S.accent); else root.style.removeProperty("--c-accent");
    }
    function paintRoom() {
      var R = S.room, id = R.ids[R.at], th = byId[id];
      wear(id);
      var track = R.el.querySelector(".svd-room__track");
      track.style.transform = "translateX(" + (-(R.at * (264 + 28)) - 132) + "px)";
      Array.prototype.forEach.call(track.children, function (c, i) { c.classList.toggle("is-here", i === R.at); });
      R.el.querySelector(".svd-room__name").textContent = opts.themeName(id);
      R.el.querySelector(".svd-room__desc").textContent = opts.themeDesc(id) + "  \u00b7  " + T(th.variant === "light" ? "light" : "dark") + (id === S.theme ? "  \u00b7  " + T("in_use") : "");
      Array.prototype.forEach.call(R.el.querySelectorAll("[data-acc]"), function (b, i) {
        var a = OS.accents[i];
        b.style.background = a.dark ? (th.variant === "light" ? a.light : a.dark) : th.colors.accent;
        b.classList.toggle("is-on", (S.accent || null) === (a.dark ? (th.variant === "light" ? a.light : a.dark) : null));
        b.classList.toggle("is-sel", R.zone === "accents" && R.acc === i);
      });
      say(opts.themeName(id));
    }
    function keepRoom() { var id = S.room.ids[S.room.at]; closeRoom(true); keepTheme(id); notify("Simurvan", T("theme_kept_s").replace("{x}", opts.themeName(id)), T("theme_kept_b")); }
    function closeRoom(kept) { if (!S.room) return; S.room.el.remove(); S.room = null; if (!kept) wear(S.theme); refocus(); }
    function roomKey(e) {
      var R = S.room, k = e.key;
      var fwd = fa ? "ArrowLeft" : "ArrowRight", back = fa ? "ArrowRight" : "ArrowLeft";
      if (k === "Escape") { closeRoom(false); return; }
      if (k === "Enter") { if (R.zone === "accents") chooseAccent(); else { keepRoom(); return; } }
      else if (k === "Tab") R.zone = R.zone === "themes" ? "accents" : "themes";
      else if (k === fwd || k === "l") { if (R.zone === "themes") R.at = (R.at + 1) % R.ids.length; else R.acc = (R.acc + 1) % OS.accents.length; }
      else if (k === back || k === "h") { if (R.zone === "themes") R.at = (R.at - 1 + R.ids.length) % R.ids.length; else R.acc = (R.acc - 1 + OS.accents.length) % OS.accents.length; }
      else if (k === "Home") R.at = 0;
      else if (k === "End") R.at = R.ids.length - 1;
      else if (k === "ArrowDown") R.zone = "accents";
      else if (k === "ArrowUp") R.zone = "themes";
      else if (k === " " && R.zone === "accents") chooseAccent();
      else return;
      paintRoom();
    }

    /* ---------------- Lock, sleep, log out, restart ---------------- */
    function lockScreen() {
      closeOverlays();
      var l = el("div", "svd-lock");
      var th = byId[S.theme];
      l.innerHTML = '<div class="svd-lock__bg" style="--wall:' + esc(wallCss(th.wallpaper, 960)) + '"></div><div class="svd-lock__scrim"></div><div class="svd-lock__field"><span class="svd-lock__ph">' + esc(T("password")) + '</span><span class="svd-lock__dash"></span></div><div class="svd-lock__lay">' + esc(fa ? "Persian" : "English (US)") + '</div><p class="svd-lock__hint">' + esc(T("lock_hint")) + "</p>";
      layer.appendChild(l);
      S.lock = { el: l, n: 0 };
      say(T("locked"));
    }
    function lockKey(e) {
      var L = S.lock, k = e.key;
      if (k === "Escape") L.n = 0;
      else if (k === "Backspace") L.n = Math.max(0, L.n - 1);
      else if (k === "Enter") { if (L.n > 0) { L.el.querySelector(".svd-lock__field").classList.add("is-ok"); L.el.classList.add("is-gone"); var x = L.el; S.lock = null; setTimeout(function () { x.remove(); refocus(); }, 220); say(T("unlocked")); } return; }
      else if (k.length === 1 && !e.ctrlKey && !e.metaKey) L.n++;
      else return;
      L.el.querySelector(".svd-lock__ph").hidden = L.n > 0;
      L.el.querySelector(".svd-lock__dash").style.setProperty("--n", (L.n * 14) + "px");
    }
    function power(what, direct) {
      if (!direct && (what === "logout" || what === "reboot" || what === "poweroff") && pv.ask !== what) { pv.ask = what; renderPanel(); return; }
      closeOverlays();
      if (what === "lock") lockScreen();
      else if (what === "suspend") { S.sleep = true; dim.style.setProperty("--svd-dim", "1"); }
      else if (what === "logout") { resetDesktop(); boot(false); }
      else if (what === "reboot") { resetDesktop(); boot(true); }
      else if (what === "poweroff") close();
    }
    function wake() { S.sleep = false; setBright(S.bright); osd.classList.remove("is-on"); }
    function resetDesktop() {
      Object.keys(S.wins).forEach(function (k) { var w = S.wins[k]; if (w.el.parentNode) w.el.parentNode.removeChild(w.el); });
      S.wins = {}; S.spaces = {}; S.lastWin = null;
      Object.keys(wsEls).forEach(function (n) { wsEls[n].remove(); });
      wsEls = {};
      S.ws = 1; wsEl(1);
      layout();
    }

    /* ---------------- Boot: the light along the Simurgh, then the login screen ---------------- */
    function zLayout(w, h) {
      var bw = 747, bh = 719;
      var s = Math.min(h * 0.34 / bh, w * 0.5 / bw);
      var W2 = Math.floor(bw * s), H2 = Math.floor(bh * s);
      var x = Math.floor(w / 2 - W2 / 2), y = Math.floor(h / 2 - H2 / 2 - h * 0.03);
      var dot = Math.max(6, Math.round(W2 * 0.026));
      var dotY = y + H2 + Math.round(H2 * 0.36);
      var lineW = Math.round(W2 * 0.66);
      return { x: x, y: y, w: W2, h: H2, dot: dot, step: Math.round(dot * 2), dotY: dotY, lineY: dotY + Math.round(dot * 1.9), lineW: lineW, max: Math.floor((lineW - dot) / Math.round(dot * 2)) + 1 };
    }
    function boot(cold) {
      closeOverlays();
      var b = el("div", "svd-boot");
      b.setAttribute("role", "dialog");
      b.setAttribute("aria-label", T("login"));
      var z = zLayout(W(), H());
      var bands = "";
      for (var i = 0; i < 16; i++) bands += '<i class="band" style="--m:url(' + new URL("assets/img/simurgh/trace-" + (i < 10 ? "0" : "") + i + ".png", document.baseURI).href + ')"></i>';
      b.innerHTML = '<div class="svd-boot__bird" style="left:' + z.x + "px;top:" + z.y + "px;width:" + z.w + "px;height:" + z.h + 'px">' + BIRD + bands + "</div>" +
        '<div class="svd-boot__dots" style="left:0;right:0;top:' + (z.dotY - z.dot / 2) + "px;gap:" + (z.step - z.dot) + 'px"></div>' +
        '<div class="svd-boot__line" style="left:' + Math.round(W() / 2 - z.lineW / 2) + "px;top:" + z.lineY + "px;width:" + z.lineW + 'px"></div>' +
        '<div class="svd-boot__fill" style="left:' + Math.round(W() / 2 - z.lineW / 2) + "px;top:" + z.lineY + 'px"></div>' +
        '<p class="svd-boot__hint" style="top:' + (z.lineY + z.dot * 2) + 'px">' + esc(T("login_hint")) + "</p>";
      layer.appendChild(b);
      S.boot = { el: b, z: z, n: 0, phase: "trace" };
      var bird = b.querySelector(".svd-boot__bird");
      bird.style.opacity = "0";
      var t0 = 0, dur = motionless ? 0 : 2200;
      var bandEls = b.querySelectorAll(".band");
      var sp = 1 / 15;
      function frame(ts) {
        if (!S.boot || S.boot.el !== b) return;
        if (!t0) t0 = ts;
        var p = dur ? Math.min(1, (ts - t0) / dur) : 1;
        var e = -(Math.cos(Math.PI * p) - 1) / 2;
        var front = e * (1 + sp);
        bird.style.opacity = String(Math.min(1, 0.15 + p * 1.6));
        for (var i = 0; i < 16; i++) bandEls[i].style.opacity = p >= 1 ? 0 : Math.max(0, 1 - Math.abs(front - i * sp) / sp).toFixed(3);
        if (p < 1) requestAnimationFrame(frame); else S.boot.phase = "login";
      }
      setTimeout(function () { requestAnimationFrame(frame); }, cold ? 500 : 150);
      typer.value = "";
      refocus();
      say(T("login"));
    }
    function bootKey(e) {
      var B = S.boot, k = e.key;
      if (k === "Escape") B.n = 0;
      else if (k === "Backspace") B.n = Math.max(0, B.n - 1);
      else if (k === "Enter") { if (B.n > 0 && B.phase !== "go") enterDesktop(); return; }
      else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) B.n++;
      else return;
      paintDots();
    }
    function paintDots() {
      var B = S.boot, n = Math.min(B.n, B.z.max), d = B.z.dot;
      var h = "";
      for (var i = 0; i < n; i++) h += '<i style="width:' + d + "px;height:" + d + 'px"></i>';
      B.el.querySelector(".svd-boot__dots").innerHTML = h;
    }
    function enterDesktop() {
      var B = S.boot;
      B.phase = "go";
      B.el.querySelector(".svd-boot__dots").innerHTML = "";
      B.el.querySelector(".svd-boot__hint").textContent = "";
      var fill = B.el.querySelector(".svd-boot__fill");
      fill.style.width = B.z.lineW + "px";
      setTimeout(function () {
        B.el.classList.add("is-gone");
        setTimeout(function () { B.el.remove(); if (S.boot === B) S.boot = null; refocus(); }, motionless ? 0 : 420);
        setTimeout(function () { notify("Simurvan", T("welcome_s"), T("welcome_b").split("{s}").join(S.superWord)); }, motionless ? 0 : 700);
      }, motionless ? 0 : 950);
    }

    /* ---------------- Keyboard ---------------- */
    function closeOverlays() {
      if (S.menu) closeMenu();
      if (S.panel) closePanel();
      if (S.room) closeRoom(false);
      if (S.switcher) { S.switcher.remove(); S.switcher = null; }
      if (S.barMode) { S.barMode = false; root.classList.remove("is-barmode"); hideModeHint(); paintBar(); }
    }
    function refocus() {
      if (!root.isConnected) return;
      var a = document.activeElement;
      if (S.menu || (S.panel && S.panel.id === "keys")) return;
      if (a !== typer) typer.focus({ preventScroll: true });
    }
    var DIRS = { KeyH: "left", KeyJ: "down", KeyK: "up", KeyL: "right", ArrowLeft: "left", ArrowDown: "down", ArrowUp: "up", ArrowRight: "right" };
    function isSuper(e) { return S.locked ? (e.metaKey || e.altKey) : e.altKey; }
    function superBinding(e) {
      var c = e.code, sh = e.shiftKey, ct = e.ctrlKey;
      if (ct) {
        var cp = { KeyW: "wifi", KeyB: "bluetooth", KeyA: "sound", KeyD: "display", KeyP: "battery", KeyC: "calendar", KeyU: "media", KeyI: "notifications", KeyO: "about", KeyG: "updates", Escape: "power" };
        if (c === "KeyL") return function () { if (!S.lock) lockScreen(); };
        if (cp[c]) return function () { togglePanel(cp[c], true); };
        if (c === "KeyN") return function () { notSupported(T("new_project")); };
        if (c === "KeyK") return function () { notSupported(T("p_keyboard")); };
        if (c === "KeyT") return function () { notSupported(T("p_time")); };
        if (c === "KeyF") return function () { notSupported(T("p_firmware")); };
        return null;
      }
      if (DIRS[c]) return sh ? function () { moveWin(DIRS[c]); } : function () { moveFocus(DIRS[c]); };
      var dm = /^Digit([1-9])$/.exec(c);
      if (dm) return sh ? function () { sendTo(+dm[1]); } : function () { closeOverlays(); goWs(+dm[1]); };
      if (sh) {
        if (c === "KeyT") return function () { if (S.room) closeRoom(false); else openRoom(); };
        if (c === "KeyS") return function () { notSupported(T("screenshot")); };
        if (c === "KeyR") return function () { notSupported(T("record"), true); };
        if (c === "KeyP") return function () { notSupported(T("save_session")); };
        return null;
      }
      var m = {
        Space: toggleMenu, Slash: function () { togglePanel("keys", true); },
        Enter: function () { closeOverlays(); runAction("app:terminal"); }, KeyE: function () { closeOverlays(); runAction("app:files"); },
        KeyB: function () { runAction("app:browser"); }, KeyN: function () { closeOverlays(); openWin("edit"); },
        KeyQ: function () { closeWin(); }, KeyF: toggleFull, KeyT: toggleFloat,
        Tab: function () { runAction("window:last"); }, KeyM: toggleFocus, KeyX: toggleBarMode, KeyP: toggleSwitcher,
        KeyV: function () { notSupported(T("clipboard"), true); }, Backquote: function () { notSupported(T("prev_project")); }
      };
      return m[c] || null;
    }
    function onKey(e) {
      if (!root.isConnected) return;
      if (opts.mode === "inline" && !root.contains(document.activeElement) && document.activeElement !== root) return;
      if (S.sleep) { e.preventDefault(); wake(); return; }
      if (S.boot) { e.preventDefault(); if (S.boot.phase !== "trace" || e.key.length === 1) { S.boot.phase = S.boot.phase === "go" ? "go" : "login"; bootKey(e); } return; }
      if (S.lock) { e.preventDefault(); if (isSuper(e) && e.ctrlKey && e.code === "KeyL") return; lockKey(e); return; }
      var menuAlt = S.menu && !S.locked && e.altKey && /^Digit[1-6]$/.test(e.code) && !S.menu.q;
      if (isSuper(e) && e.key !== "Alt" && e.key !== "Meta" && !menuAlt) {
        var fn = superBinding(e);
        if (fn) { e.preventDefault(); e.stopPropagation(); fn(); return; }
        if (!S.menu) { e.preventDefault(); return; }
      }
      if (e.key === "Alt" || e.key === "Meta") { if (S.locked || e.key === "Alt") e.preventDefault(); return; }
      if (S.room) { e.preventDefault(); roomKey(e); return; }
      if (S.menu) { menuKey(e); return; }
      if (S.panel) { if (S.panel.id !== "keys" || e.key === "Escape") { e.preventDefault(); panelKey(e); } return; }
      if (S.switcher) { e.preventDefault(); if (e.key === "Escape") toggleSwitcher(); else if (e.key === "Enter") { toggleSwitcher(); openWin("term", HOME + "/code/simurvan"); } return; }
      if (S.barMode) { e.preventDefault(); barModeKey(e); return; }
      var w = focused();
      if (w && w.key && w.key(e)) { e.preventDefault(); return; }
      if (e.key === "Tab") e.preventDefault();
    }
    var docKey = function (e) { onKey(e); };
    document.addEventListener("keydown", docKey, true);
    typer.addEventListener("input", function () {
      var v = typer.value; typer.value = "";
      if (!v) return;
      if (S.boot) { S.boot.n += v.length; S.boot.phase = "login"; paintDots(); return; }
      if (S.lock) { S.lock.n += v.length; lockKey({ key: "" }); return; }
      var w = focused(); if (w && w.text) w.text(v);
    });
    root.addEventListener("paste", function (e) {
      var tx = (e.clipboardData && e.clipboardData.getData("text")) || "";
      var w = focused();
      if (tx && w && w.text && !S.menu) { e.preventDefault(); w.text(tx.replace(/\n/g, " ")); }
    });
    root.addEventListener("mousedown", function (e) {
      if (S.sleep) { wake(); return; }
      if (S.panel && !S.panel.el.contains(e.target) && !bar.contains(e.target)) closePanel();
      if (S.switcher && !S.switcher.contains(e.target)) toggleSwitcher();
      if (!e.target.closest("input")) setTimeout(refocus, 0);
    });

    /* ---------------- The demo's own label ---------------- */
    function paintChrome() {
      chrome.innerHTML = "<b>" + esc(T("demo")) + "</b><span>" + esc(S.locked ? T("super_real_short") : T("super_alt_short")) + "</span>" +
        (opts.mode === "inline" ? '<button type="button" data-full>' + icon("scaling") + esc(T("go_full")) + "</button>" : "") +
        '<button type="button" data-close>' + icon("x") + esc(T("leave")) + "</button>";
    }
    chrome.addEventListener("click", function (e) {
      if (e.target.closest("[data-close]")) close();
      if (e.target.closest("[data-full]")) { var o = Object.assign({}, opts, { mode: "full" }); var f = document.createElement("div"); f.className = "svd-full"; f.lang = "en"; f.dir = "ltr"; document.body.appendChild(f); if (f.requestFullscreen) f.requestFullscreen().catch(function () {}); o.host = f; var back = opts.onClose; close(true); o.onClose = function () { if (f.parentNode) f.parentNode.removeChild(f); back(); }; open(o); }
    });
    paintChrome();

    /* ---------------- Full screen and the real SUPER key ---------------- */
    function onFs() {
      if (opts.mode !== "full") return;
      if (!document.fullscreenElement && S.wasFs) { close(); return; }
      if (document.fullscreenElement) {
        S.wasFs = true;
        if (navigator.keyboard && navigator.keyboard.lock) {
          navigator.keyboard.lock().then(function () { S.locked = true; S.superWord = T("super_key"); paintChrome(); }, function () {});
        }
        setTimeout(function () { paintWall(); Object.keys(S.spaces).forEach(function (n) { layout(+n); }); if (S.boot && S.boot.phase !== "go") { var n = S.boot.n; S.boot.el.remove(); S.boot = null; boot(true); S.boot.n = n; } }, 60);
      }
    }
    document.addEventListener("fullscreenchange", onFs);
    if (document.fullscreenElement) onFs();
    var ro = new ResizeObserver(function () {
      var mono = clamp(Math.round(W() / 104), 12, 15);
      root.style.setProperty("--mono", mono + "px");
      Object.keys(S.spaces).forEach(function (n) { layout(+n); });
      Object.keys(S.wins).forEach(function (k) { if (S.wins[k].relayout) S.wins[k].relayout(); });
      if (S.panel) renderPanel();
    });
    ro.observe(root);

    if (navigator.getBattery) navigator.getBattery().then(function (b) {
      var upd = function () { S.battery = { p: Math.round(b.level * 100), c: b.charging }; paintBar(); };
      if (b.level < 1 || !b.charging) { upd(); b.addEventListener("levelchange", upd); b.addEventListener("chargingchange", upd); }
    }).catch(function () {});

    /* ---------------- Start ---------------- */
    root.setAttribute("aria-label", T("aria"));
    paintWall();
    wsEl(1);
    layout();
    boot(true);
    typer.focus({ preventScroll: true });

    function close(silent) {
      if (!root.isConnected) return;
      document.removeEventListener("keydown", docKey, true);
      document.removeEventListener("fullscreenchange", onFs);
      clearInterval(clockTimer);
      ro.disconnect();
      if (navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock();
      root.remove();
      if (current && current.root === root) current = null;
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
      if (!silent && opts.onClose) opts.onClose();
    }
    current = {
      root: root, close: close,
      // For the site's own checks and screenshots.
      api: { openWin: function (k, a) { return openWin(k, a); }, runAction: runAction, togglePanel: togglePanel, openRoom: openRoom, toggleMenu: toggleMenu, login: function () { if (S.boot) { S.boot.n = 4; S.boot.phase = "login"; enterDesktop(); } }, state: S, goWs: goWs, key: function (init) { onKey(Object.assign({ preventDefault: function () {}, stopPropagation: function () {}, key: "", code: "", shiftKey: false, ctrlKey: false, altKey: false, metaKey: false }, init)); } }
    };
    return current;
  }

  window.SVDemo = { open: open, current: function () { return current; } };
})();
