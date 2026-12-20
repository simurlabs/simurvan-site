/* Simurvan site: one classic script, no build. It reads window.SV_DATA
   (themes and the menu's actions, copied from simurlabs/os) and
   window.SV_I18N (Persian words), and release.json for the download. */
(function () {
  "use strict";

  var D = window.SV_DATA || { themes: [], actions: [] };
  var L = window.SV_I18N || { fa: {}, dyn: { en: {}, fa: {} }, actions_fa: {}, themes_fa: {}, meta: { en: {}, fa: {} } };
  var root = document.documentElement;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var isMac = /Mac|iPhone|iPad/.test(navigator.platform || "");

  function store(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; }
    return null;
  }
  function lang() { return root.lang === "fa" ? "fa" : "en"; }
  function t(key, x) {
    var s = (L.dyn[lang()] && L.dyn[lang()][key]) || L.dyn.en[key] || key;
    return typeof s === "string" && x !== undefined ? s.replace("{x}", x) : s;
  }
  function num(n, opts) { return Number(n).toLocaleString(lang() === "fa" ? "fa-IR" : "en-US", opts || {}); }

  /* ---------- Toast and live region ---------- */
  var toastEl = $("[data-toast]"), toastTimer = 0;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("is-on"); }, 2400);
  }
  var live = $("[data-live]");
  function say(msg) { if (live) { live.textContent = ""; setTimeout(function () { live.textContent = msg; }, 30); } }

  /* ---------- Language ---------- */
  var enText = {}, enAttr = [];
  $$("[data-i18n]").forEach(function (el) { enText[el.getAttribute("data-i18n")] = enText[el.getAttribute("data-i18n")] || el.innerHTML; });
  $$("[data-i18n-attr]").forEach(function (el) {
    el.getAttribute("data-i18n-attr").split(";").forEach(function (pair) {
      var p = pair.split(":");
      enAttr.push({ el: el, attr: p[0], key: p[1], en: el.getAttribute(p[0]) });
    });
  });
  function applyLang(l, persist) {
    var fa = l === "fa";
    root.lang = fa ? "fa" : "en";
    root.dir = fa ? "rtl" : "ltr";
    $$("[data-i18n]").forEach(function (el) {
      var k = el.getAttribute("data-i18n");
      var v = fa ? L.fa[k] : enText[k];
      if (v !== undefined) el.innerHTML = v;
    });
    enAttr.forEach(function (a) {
      var v = fa ? L.fa[a.key] : a.en;
      if (v !== undefined && v !== null) a.el.setAttribute(a.attr, v);
    });
    var m = L.meta[l] || L.meta.en;
    if (m.title) document.title = m.title;
    var md = $('meta[name="description"]');
    if (md && m.description) md.setAttribute("content", m.description);
    var lt = $("[data-lang-toggle]");
    if (lt) lt.setAttribute("aria-label", fa ? L.fa.lang_aria : "Read this site in Persian (فارسی)");
    if (persist) {
      store("sv-lang", l);
      var u = new URL(location.href);
      if (fa) u.searchParams.set("lang", "fa"); else u.searchParams.delete("lang");
      history.replaceState(null, "", u.pathname + u.search + u.hash);
    }
    document.dispatchEvent(new CustomEvent("sv:lang"));
  }
  $$("[data-lang-toggle]").forEach(function (b) {
    b.addEventListener("click", function () { applyLang(lang() === "fa" ? "en" : "fa", true); });
  });

  /* ---------- Release ---------- */
  var rel = null;
  function fmtDate(iso) {
    var d = new Date(iso + "T12:00:00Z");
    if (isNaN(d)) return iso;
    return new Intl.DateTimeFormat(lang() === "fa" ? "fa-IR" : "en-GB", { dateStyle: "long" }).format(d);
  }
  function sizeText(b) { return num(b / 1073741824, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + " " + t("size_unit"); }
  var downloadFrom = "github";
  function paintRelease() {
    if (!rel) return;
    var meta = rel.version + "  \u00b7  ISO  \u00b7  " + sizeText(rel.size_bytes);
    $$("[data-release-meta]").forEach(function (el) { el.textContent = meta; });
    $$("[data-release-version]").forEach(function (el) { el.textContent = rel.version; });
    $$("[data-release-iso]").forEach(function (el) { el.textContent = rel.iso; });
    $$("[data-release-date]").forEach(function (el) { el.textContent = fmtDate(rel.date); });
    $$("[data-release-sha]").forEach(function (el) { el.textContent = rel.sha256; });
    var fp = $("[data-fingerprint]");
    if (fp && rel.release_key_primary) fp.textContent = rel.release_key_primary.replace(/(.{4})/g, "$1 ").trim().replace(/^((?:\S+ ){4}\S+) /, "$1  ");
    var links = { sig: rel.sig, sha: rel.sha256_url, notes: rel.github_release };
    $$("[data-link]").forEach(function (a) { var h = links[a.getAttribute("data-link")]; if (h) a.href = h; });
    var href = downloadFrom === "archive"
      ? "https://archive.org/download/" + encodeURIComponent(rel.archive_item) + "/" + encodeURIComponent(rel.iso)
      : rel.github_iso;
    $$("[data-download]").forEach(function (a) {
      a.href = href;
      a.setAttribute("download", rel.iso);
      a.setAttribute("type", "application/x-iso9660-image");
    });
    var from = $("[data-download-from]");
    if (from) from.textContent = downloadFrom === "archive" ? t("from_archive") : t("from_github");
  }
  function checkArchive() {
    // Releases after ADR 0174 keep the ISO on archive.org. Use it when the
    // item really lists the file; otherwise the GitHub release's copy.
    if (!rel || !rel.archive_item || !window.fetch) return;
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 5000);
    fetch("https://archive.org/metadata/" + encodeURIComponent(rel.archive_item), { signal: ctl ? ctl.signal : undefined, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (m) {
        var files = (m && m.files) || [];
        var hit = files.some(function (f) { return f && f.name === rel.iso; });
        if (hit) { downloadFrom = "archive"; paintRelease(); }
      })
      .catch(function () {})
      .then(function () { clearTimeout(timer); });
  }
  if (window.fetch && location.protocol !== "file:") {
    fetch("release.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { rel = j; paintRelease(); checkArchive(); })
      .catch(function () {});
  }

  /* ---------- Themes ---------- */
  var themes = D.themes || [];
  var byId = {};
  themes.forEach(function (th) { byId[th.id] = th; });
  var current = byId[root.getAttribute("data-theme")] ? root.getAttribute("data-theme") : "sunset";
  var kept = current;
  function wallSrc(name, w, ext) { return "assets/img/wall/" + name + "-" + w + "." + ext; }
  function absUrl(p) { return new URL(p, document.baseURI).href; }
  function srcset(name, ext) { return [960, 1600, 2560].map(function (w) { return wallSrc(name, w, ext) + " " + w + "w"; }).join(", "); }
  function lum(hex) {
    var c = hex.replace("#", "");
    var rgb = [0, 2, 4].map(function (i) {
      var v = parseInt(c.substr(i, 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function desc(th) { return lang() === "fa" && L.themes_fa[th.id] ? L.themes_fa[th.id] : th.description; }

  var heroPic = $("[data-wall]");
  var stage = $("#stage");
  function applyTheme(id, persist) {
    var th = byId[id];
    if (!th) return;
    current = id;
    root.setAttribute("data-theme", id);
    var tc = $('meta[name="theme-color"]');
    if (tc) tc.setAttribute("content", th.colors.base);
    if (persist) { kept = id; store("sv-theme", id); }
    // Hero picture.
    if (heroPic) {
      if (th.wallpaper) {
        heroPic.classList.remove("is-plain");
        var s = heroPic.querySelectorAll("source");
        s[0].srcset = srcset(th.wallpaper, "avif");
        s[1].srcset = srcset(th.wallpaper, "webp");
        heroPic.querySelector("img").src = wallSrc(th.wallpaper, 1600, "webp");
      } else {
        heroPic.classList.add("is-plain");
      }
    }
    // The demo desktop's picture.
    if (stage) {
      var sw = window.innerWidth < 900 ? 960 : 1600;
      var w = th.wallpaper
        ? 'image-set(url("' + absUrl(wallSrc(th.wallpaper, sw, "avif")) + '") type("image/avif"), url("' + absUrl(wallSrc(th.wallpaper, sw, "webp")) + '") type("image/webp"))'
        : "none";
      stage.style.setProperty("--wall", w);
      $$(".lock", stage).forEach(function (el) { el.style.setProperty("--wall", w); });
    }
    paintRoom();
    $$("[data-theme-name]").forEach(function (el) { el.textContent = th.name; });
    var sn = $("[data-strip-name]");
    if (sn) sn.textContent = th.name;
  }

  var list = $("[data-theme-list]");
  function buildRoom() {
    if (!list) return;
    list.innerHTML = "";
    themes.forEach(function (th) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "swatch-btn";
      b.setAttribute("role", "radio");
      b.setAttribute("data-pick", th.id);
      b.style.setProperty("--sw-base", th.colors.base);
      b.style.setProperty("--sw-accent", th.colors.accent);
      b.style.setProperty("--sw-second", th.colors.turquoise);
      b.innerHTML = '<span class="sw" aria-hidden="true"></span><span><b></b><small></small></span>';
      b.querySelector("b").textContent = th.name;
      b.querySelector("small").textContent = desc(th);
      list.appendChild(b);
    });
    list.addEventListener("click", function (e) {
      var b = e.target.closest("[data-pick]");
      if (b) { applyTheme(b.getAttribute("data-pick"), true); }
    });
    list.addEventListener("keydown", function (e) {
      var keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
      if (!(e.key in keys) && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      var i = themes.findIndex(function (x) { return x.id === current; });
      var step = keys[e.key] || 0;
      if (root.dir === "rtl" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) step = -step;
      var n = e.key === "Home" ? 0 : e.key === "End" ? themes.length - 1 : (i + step + themes.length) % themes.length;
      applyTheme(themes[n].id, true);
      var nb = list.querySelector('[data-pick="' + themes[n].id + '"]');
      if (nb) nb.focus();
    });
  }
  function paintRoom() {
    var th = byId[current];
    if (!th) return;
    $$("[data-pick]").forEach(function (b) {
      var on = b.getAttribute("data-pick") === current;
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
      var tt = byId[b.getAttribute("data-pick")];
      b.querySelector("small").textContent = desc(tt);
    });
    var nm = $("[data-room-name]"); if (nm) nm.textContent = th.name;
    var ds = $("[data-room-desc]"); if (ds) ds.textContent = desc(th);
    var pic = $("[data-room-pic]");
    if (pic) {
      if (th.wallpaper) {
        pic.innerHTML = '<picture><source type="image/avif" srcset="' + wallSrc(th.wallpaper, 480, "avif") + " 480w, " + wallSrc(th.wallpaper, 960, "avif") + " 960w, " + wallSrc(th.wallpaper, 1600, "avif") + ' 1600w" sizes="(min-width: 64rem) 60vw, 100vw"><source type="image/webp" srcset="' + wallSrc(th.wallpaper, 480, "webp") + " 480w, " + wallSrc(th.wallpaper, 960, "webp") + ' 960w" sizes="(min-width: 64rem) 60vw, 100vw"><img alt="" width="960" height="540" loading="lazy" decoding="async" src="' + wallSrc(th.wallpaper, 960, "webp") + '"></picture>';
        pic.querySelector("img").alt = th.name + ": " + desc(th);
      } else {
        pic.innerHTML = '<div class="plain" role="img"><svg viewBox="182 194.5 660 635" aria-hidden="true"><use href="#bird"/></svg></div>';
        pic.firstChild.setAttribute("aria-label", t("no_wall"));
      }
    }
    var sw = $("[data-swatches]");
    if (sw) {
      sw.innerHTML = "";
      Object.keys(th.colors).forEach(function (k) {
        var li = document.createElement("li");
        li.innerHTML = '<i aria-hidden="true"></i><span></span><code></code>';
        li.querySelector("i").style.setProperty("--c", th.colors[k]);
        li.querySelector("span").textContent = k.replace("_", " ");
        li.querySelector("code").textContent = th.colors[k];
        sw.appendChild(li);
      });
    }
    var ck = $("[data-room-check]");
    if (ck) {
      var c = th.colors;
      var f = function (v) { return num(v, { maximumFractionDigits: 1, minimumFractionDigits: 1 }); };
      var a = ratio(c.text, c.base), b = ratio(c.subtext, c.surface), m = ratio(c.muted, c.raised);
      ck.innerHTML = "";
      ck.appendChild(document.createTextNode(t("contrast").replace("{a}", f(a)).replace("{b}", f(b)).replace("{c}", f(m)) + " "));
      if (Math.min(a, b, m) >= 4.5) { var bb = document.createElement("b"); bb.textContent = t("contrast_pass"); ck.appendChild(bb); }
    }
  }

  /* ---------- Header ---------- */
  var top = $(".top");
  var lastY = -1;
  function onScroll() {
    var y = window.scrollY;
    if ((y > 24) !== (lastY > 24) && top) top.classList.toggle("is-scrolled", y > 24);
    lastY = y;
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  if ("IntersectionObserver" in window) {
    var navLinks = $$(".nav a");
    var navIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        navLinks.forEach(function (a) {
          if (a.getAttribute("href") === "#" + e.target.id) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
        });
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    ["desktop", "themes", "never-breaks", "roadmap"].forEach(function (id) { var s = document.getElementById(id); if (s) navIO.observe(s); });
  }

  /* ---------- Hero ---------- */
  var mark = $("[data-mark]");
  var heroIn = $(".hero__in");
  var heroEnter = [$(".hero__kicker"), $(".hero__title"), $(".hero__lede"), $(".hero__actions"), $(".hero__fine")];
  if (!reduced.matches && heroIn) {
    heroEnter.forEach(function (el, i) { if (el) { el.classList.add("enter"); el.style.setProperty("--delay", 250 + i * 110 + "ms"); } });
  }
  function startHero() {
    if (heroIn) heroIn.classList.add("is-in");
    if (mark && !reduced.matches) mark.classList.add("is-playing");
  }
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 250); })]).then(function () { requestAnimationFrame(startHero); });
  } else { startHero(); }
  if (mark) {
    var replay = function () {
      if (reduced.matches) return;
      mark.classList.remove("is-playing");
      void mark.offsetWidth;
      mark.classList.add("is-playing");
    };
    var hk = $(".hero__kicker");
    if (hk) hk.addEventListener("click", replay);
  }
  var heroImg = heroPic ? heroPic.querySelector("img") : null;
  var ticking = false;
  function parallax() {
    ticking = false;
    if (!heroImg || reduced.matches) return;
    var y = window.scrollY, h = window.innerHeight;
    if (y > h * 1.2) return;
    heroImg.style.transform = "translate3d(0," + (y * 0.22).toFixed(1) + "px,0) scale(" + (1.04 + y / h * 0.04).toFixed(4) + ")";
  }
  window.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(parallax); } }, { passive: true });
  document.addEventListener("sv:lang", parallax);
  parallax();

  /* ---------- Reveal on scroll ---------- */
  if ("IntersectionObserver" in window && !reduced.matches) {
    var targets = $$(".sec__head, .stage-wrap, .room, .upd, .file, .tile, .dlx, .reqs, .phases li, .join, .never__more > div");
    targets.forEach(function (el) { el.classList.add("reveal"); });
    root.classList.add("reveal-ready");
    var rio = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("is-in"); rio.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    targets.forEach(function (el) { rio.observe(el); });
  }

  /* ---------- Copy ---------- */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { toast(t("copied")); }, function () { toast(t("copy_failed")); });
    }
    var ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    toast(ok ? t("copied") : t("copy_failed"));
    return Promise.resolve();
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-copy]");
    if (!b) return;
    var what = b.getAttribute("data-copy"), text = "";
    if (what === "sha") text = rel ? rel.sha256 : ($("[data-release-sha]") || {}).textContent || "";
    else if (what === "toml") text = $("[data-toml]").innerText.replace(/\u00a0/g, " ").replace(/^ $/gm, "");
    else if (/^cmd\d$/.test(what)) text = $('[data-cmd="' + what.slice(3) + '"]').textContent;
    if (!text) return;
    copyText(text.trim() + "\n");
    var use = b.querySelector("use");
    if (use) { use.setAttribute("href", "#i-check"); setTimeout(function () { use.setAttribute("href", "#i-copy"); }, 1600); }
  });

  /* ---------- One file ---------- */
  var noteKey = $("[data-file-key]"), noteDesc = $("[data-file-desc]");
  var lines = $$("button.ln");
  var activeLine = lines[0];
  function showLine(b) {
    if (!b) return;
    activeLine = b;
    lines.forEach(function (x) { x.classList.toggle("is-on", x === b); });
    if (noteKey) noteKey.textContent = b.getAttribute("data-k");
    if (noteDesc) { noteDesc.removeAttribute("data-i18n"); noteDesc.textContent = t(b.getAttribute("data-d")); }
  }
  lines.forEach(function (b) {
    b.setAttribute("aria-describedby", "file-desc");
    b.addEventListener("pointerenter", function () { showLine(b); });
    b.addEventListener("focus", function () { showLine(b); });
    b.addEventListener("click", function () { showLine(b); });
  });
  if (noteDesc) noteDesc.id = "file-desc";
  document.addEventListener("sv:lang", function () { showLine(activeLine); });

  /* ---------- It never breaks ---------- */
  var upd = $("[data-upd]");
  if (upd) {
    var steps = $$("[data-step]", upd);
    var log = $("[data-log]", upd);
    var runBtns = $$("[data-run]", upd);
    var running = false;
    var endTitle = $("[data-end-title]", upd), endDesc = $("[data-end-desc]", upd);
    var wait = function (ms) { return new Promise(function (r) { setTimeout(r, reduced.matches ? 60 : ms); }); };
    var line = function (text, cls) {
      var p = document.createElement("p");
      if (cls) p.className = cls;
      p.textContent = text;
      log.appendChild(p);
      log.scrollTop = log.scrollHeight;
    };
    var mark2 = function (id, cls) {
      steps.forEach(function (s) { if (s.getAttribute("data-step") === id) { s.classList.remove("is-run", "is-ok", "is-fail", "is-undo"); if (cls) s.classList.add(cls); } });
    };
    var run = function (kind, btn) {
      if (running) return;
      running = true;
      runBtns.forEach(function (b) { b.setAttribute("aria-disabled", "true"); });
      btn.setAttribute("aria-busy", "true");
      steps.forEach(function (s) { s.classList.remove("is-run", "is-ok", "is-fail", "is-undo"); });
      log.innerHTML = "";
      var lg = t("log");
      var seq = [["checks", lg.checks], ["fetch", lg.fetch], ["before", lg.before], ["snap1", lg.snap1], ["apply", lg.apply], ["snap2", lg.snap2]];
      var chain = Promise.resolve();
      var n = 0;
      seq.forEach(function (s) {
        chain = chain.then(function () { mark2(s[0], "is-run"); return wait(620); }).then(function () {
          mark2(s[0], "is-ok"); n += 1; line("[" + num(n) + "/7] " + s[1], "ok");
        });
      });
      chain = chain.then(function () { mark2("after", "is-run"); return wait(900); }).then(function () {
        if (kind === "good") {
          mark2("after", "is-ok"); line("[" + num(7) + "/7] " + lg.after_ok, "ok");
          return wait(500).then(function () {
            line(lg.kept, "dim");
            mark2("end", "is-ok");
            if (endTitle) endTitle.textContent = t("end_kept");
            line(lg.end_ok, "end");
          });
        }
        mark2("after", "is-fail"); line("[" + num(7) + "/7] " + lg.after_bad, "bad");
        return wait(700).then(function () {
          mark2("end", "is-run");
          line(lg.undo1, "undo");
          return wait(650);
        }).then(function () { line(lg.undo2, "undo"); return wait(650); })
          .then(function () { line(lg.undo3, "undo"); return wait(500); })
          .then(function () {
            ["snap2", "apply"].forEach(function (id) { mark2(id, "is-undo"); });
            mark2("end", "is-undo");
            if (endTitle) endTitle.textContent = t("end_undone");
            line(lg.end_bad, "end");
          });
      }).then(function () {
        running = false;
        runBtns.forEach(function (b) { b.removeAttribute("aria-disabled"); });
        btn.removeAttribute("aria-busy");
      });
    };
    runBtns.forEach(function (b) { b.addEventListener("click", function () { run(b.getAttribute("data-run"), b); }); });
    if (endTitle) endTitle.removeAttribute("data-i18n");
    if (endDesc) { /* keeps its translated text */ }
    document.addEventListener("sv:lang", function () { if (endTitle && !running) endTitle.textContent = L.fa && lang() === "fa" ? L.fa.st_end : "Kept, or undone"; });
  }

  /* ---------- The live desktop ---------- */
  if (stage) initStage();

  function initStage() {
    var S = { open: null, opener: null, ws: 1, vol: 64, mic: 40, bri: 80, wifi: true, mute: false, night: false, net: "Studio", sel: -1, stripFrom: null };
    var menu = $("[data-menu]", stage), veil = $("[data-veil]", stage), search = $("[data-search]", stage);
    var results = $("[data-results]", stage), home = $("[data-home]", stage), osd = $("[data-osd]", stage);
    var lock = $("[data-lock]", stage), lockInput = $("[data-lock-input]", stage), lockLine = $("[data-lock-line]", stage);
    var dim = $("[data-dim]", stage), night = $("[data-night]", stage);
    var panels = {};
    $$("[data-panel]", stage).forEach(function (p) { panels[p.getAttribute("data-panel")] = p; });
    var ICON = { "app:terminal": "terminal", "app:files": "folder", "app:browser": "globe", "app:editor": "file-code", "shell:projects": "layout-grid", "shell:themes": "palette", "panel:wifi": "wifi", "panel:bluetooth": "bluetooth", "panel:sound": "volume-2", "panel:display": "sun", "panel:battery": "battery-medium", "panel:media": "music", "panel:calendar": "calendar", "panel:notifications": "bell", "panel:keys": "keyboard", "panel:keyboard": "keyboard", "power:lock": "lock", "panel:updates": "rotate-ccw", "sys:doctor": "shield-check", "toggle:night": "moon", "toggle:dnd": "bell", "toggle:mic": "mic", "shell:earlier": "history", "panel:power": "power" };
    var TABS = { apps: ["apps"], settings: ["setup", "style", "projects", "update"], switches: ["switches", "tools"], install: ["install"], power: ["system"] };
    var actions = (D.actions || []).map(function (a) {
      var g = a.group || (a.id.indexOf("app:") === 0 ? "apps" : "keys");
      return { id: a.id, title: a.title, group: g, key: a.key || null };
    });
    function title(a) { return lang() === "fa" && L.actions_fa[a.id] ? L.actions_fa[a.id] : a.title; }
    function icon(name) { return '<svg class="i" aria-hidden="true"><use href="#i-' + (name || "chevron-right") + '"/></svg>'; }
    function chord(keys) {
      if (!keys) return "";
      return '<span class="chord">' + keys.map(function (k) { return "<kbd>" + esc(k === "CTRL" ? "Ctrl" : k === "SHIFT" ? "Shift" : k) + "</kbd>"; }).join("") + "</span>";
    }
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

    // App tiles: the apps you use most.
    var appIds = ["app:terminal", "app:files", "app:browser", "app:editor", "shell:projects", "shell:themes"];
    var appsBox = $("[data-apps]", stage);
    function paintApps() {
      if (!appsBox) return;
      appsBox.innerHTML = "";
      appIds.forEach(function (id) {
        var a = actions.find(function (x) { return x.id === id; });
        if (!a) return;
        var b = document.createElement("button");
        b.type = "button"; b.className = "tile-app"; b.setAttribute("data-act", id);
        b.innerHTML = icon(ICON[id]) + "<span></span>";
        b.querySelector("span").textContent = title(a);
        appsBox.appendChild(b);
      });
    }
    paintApps();

    // Keys panel.
    var keylist = $("[data-keylist]", stage);
    function paintKeys() {
      if (!keylist) return;
      keylist.innerHTML = "";
      actions.filter(function (a) { return a.key; }).forEach(function (a) {
        var li = document.createElement("li");
        li.innerHTML = "<span></span>" + chord(a.key);
        li.querySelector("span").textContent = title(a);
        keylist.appendChild(li);
      });
    }
    paintKeys();

    // Clock, greeting, day.
    function paintTime() {
      var now = new Date();
      var loc = lang() === "fa" ? "fa-IR" : "en-GB";
      var c = $("[data-clock]", stage);
      if (c) c.textContent = new Intl.DateTimeFormat(loc, { hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
      var h = now.getHours();
      var g = h >= 5 && h < 12 ? "greet_morning" : h >= 12 && h < 17 ? "greet_afternoon" : h >= 17 && h < 22 ? "greet_evening" : "greet_night";
      var gr = $("[data-greeting]", stage); if (gr) gr.textContent = t(g);
      var dy = $("[data-day]", stage); if (dy) dy.textContent = new Intl.DateTimeFormat(loc, { weekday: "long", day: "numeric", month: "long" }).format(now);
    }
    paintTime();
    setInterval(paintTime, 30000);

    // Opening and closing.
    var cellFor = function (name) { return $('[data-open="' + name + '"].cell', stage) || $('.cell[data-open="' + name + '"]', stage); };
    function closeAll(silent) {
      var was = S.open;
      if (!was) return;
      if (was === "themes-strip" && S.stripFrom && current !== kept) applyTheme(kept, false);
      S.stripFrom = null;
      if (was === "menu") { menu.hidden = true; veil.hidden = true; resetSearch(); }
      else if (was === "lock") { lock.hidden = true; lockInput.value = ""; lockLine.style.setProperty("--w", "0%"); }
      else if (panels[was]) panels[was].hidden = true;
      $$(".cell[aria-expanded]", stage).forEach(function (c) { c.setAttribute("aria-expanded", "false"); });
      S.open = null;
      var back = S.opener;
      S.opener = null;
      if (!silent) {
        say(t("closed"));
        if (back && document.contains(back)) back.focus(); else stage.focus();
      }
    }
    function open(name, opener) {
      if (S.open === name) { closeAll(); return; }
      closeAll(true);
      S.open = name;
      S.opener = opener || document.activeElement;
      var cell = cellFor(name);
      if (cell) cell.setAttribute("aria-expanded", "true");
      if (name === "menu") {
        menu.hidden = false; veil.hidden = false;
        paintTime(); showTab("apps");
        setTimeout(function () { search.focus(); }, 20);
        say(t("open_panel", L.fa && lang() === "fa" ? L.fa.menu_title : "Simurvan menu"));
        return;
      }
      if (name === "lock") {
        lock.hidden = false;
        setTimeout(function () { lockInput.focus(); }, 20);
        return;
      }
      if (name === "themes-strip") S.stripFrom = current;
      var p = panels[name];
      if (!p) return;
      p.hidden = false;
      var f = p.querySelector("input, button.switch, button.net, [tabindex='0']");
      setTimeout(function () { if (f) f.focus(); else stage.focus(); }, 20);
      say(t("open_panel", p.getAttribute("aria-label")));
    }
    stage.addEventListener("click", function (e) {
      var o = e.target.closest("[data-open]");
      if (o) { e.stopPropagation(); open(o.getAttribute("data-open"), o); return; }
      var act = e.target.closest("[data-act]");
      if (act) { runAction(act.getAttribute("data-act")); return; }
      var tab = e.target.closest("[data-tab]");
      if (tab) { showTab(tab.getAttribute("data-tab")); return; }
      var go = e.target.closest("[data-go]");
      if (go) { goWs(+go.getAttribute("data-go")); return; }
      var net = e.target.closest("[data-net]");
      if (net) { pickNet(net.getAttribute("data-net")); return; }
      var sw = e.target.closest("[data-switch]");
      if (sw) { toggleSwitch(sw.getAttribute("data-switch")); return; }
      if (S.open && S.open !== "lock" && !e.target.closest(".panel, .menu")) closeAll(true);
    });

    // Workspaces.
    function goWs(n) {
      if (n === S.ws || !$('[data-ws="' + n + '"]', stage)) return;
      var from = S.ws;
      S.ws = n;
      $$("[data-ws]", stage).forEach(function (w) {
        var on = +w.getAttribute("data-ws") === n;
        w.hidden = !on;
        if (on) { w.style.setProperty("--from", (n > from ? 2 : -2) * (root.dir === "rtl" ? -1 : 1) + "rem"); w.classList.remove("is-entering"); void w.offsetWidth; w.classList.add("is-entering"); }
      });
      $$("[data-go]", stage).forEach(function (b) {
        var on = +b.getAttribute("data-go") === n;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    function focusWin(sel) {
      goWs(1);
      $$('[data-ws="1"] .win', stage).forEach(function (w) { w.classList.toggle("is-focus", w.matches(sel)); });
    }

    // Switches, networks, levels.
    function toggleSwitch(name) {
      var b = $('[data-switch="' + name + '"]', stage);
      if (name === "wifi") { S.wifi = !S.wifi; $("[data-nets]", stage).classList.toggle("is-off", !S.wifi); paintStatus(); }
      if (name === "mute") { S.mute = !S.mute; showOsd("vol"); paintStatus(); }
      if (name === "night") { S.night = !S.night; night.classList.toggle("is-on", S.night); }
      var v = name === "wifi" ? S.wifi : name === "mute" ? S.mute : S.night;
      if (b) b.setAttribute("aria-checked", v ? "true" : "false");
    }
    function pickNet(n) {
      S.net = n;
      $$("[data-net]", stage).forEach(function (b) {
        var on = b.getAttribute("data-net") === n;
        b.classList.toggle("is-on", on);
        var sm = b.querySelector("small");
        sm.removeAttribute("data-i18n");
        sm.textContent = on ? (lang() === "fa" ? L.fa.connected : "Connected") : "";
      });
      paintStatus();
    }
    function paintStatus() {
      var wi = $("[data-wifi-icon] use", stage); if (wi) wi.setAttribute("href", S.wifi ? "#i-wifi" : "#i-wifi-off");
      var vi = $("[data-vol-icon] use", stage); if (vi) vi.setAttribute("href", S.mute ? "#i-volume-x" : "#i-volume-2");
      var wn = $("[data-wifi-name]", stage); if (wn) wn.textContent = S.wifi ? S.net : t("wifi_off");
      var vl = $("[data-vol-label]", stage); if (vl) vl.textContent = S.mute ? t("vol_muted") : num(S.vol) + "%";
    }
    var osdTimer = 0;
    function showOsd(kind) {
      if (!osd) return;
      var v = kind === "vol" ? (S.mute ? 0 : S.vol) : kind === "mic" ? S.mic : S.bri;
      var ic = kind === "vol" ? (S.mute ? "volume-x" : "volume-2") : kind === "mic" ? "mic" : "sun";
      osd.querySelector("use").setAttribute("href", "#i-" + ic);
      osd.querySelector(".osd__bar span").style.setProperty("--p", v + "%");
      osd.querySelector("b").textContent = num(v);
      osd.classList.add("is-on");
      clearTimeout(osdTimer);
      osdTimer = setTimeout(function () { osd.classList.remove("is-on"); }, 1300);
    }
    $$("[data-level]", stage).forEach(function (r) {
      var k = r.getAttribute("data-level");
      var paint = function () {
        var v = +r.value;
        var p = (v - +r.min) / (+r.max - +r.min) * 100;
        r.style.setProperty("--p", p + "%");
        var out = $('[data-out="' + k + '"]', stage); if (out) out.textContent = num(v) + "%";
        r.setAttribute("aria-valuetext", v + "%");
        S[k] = v;
        if (k === "bri" && dim) dim.style.opacity = ((100 - v) / 100 * 0.6).toFixed(3);
      };
      paint();
      r.addEventListener("input", function () { paint(); paintStatus(); showOsd(k); });
    });

    // Search: everything at once, sums answered on the first row.
    function sum(q) {
      var s = q.replace(/\s+/g, " ").trim().toLowerCase();
      if (!/\d/.test(s) || !/^[\d\s+\-*/().%of,x]+$/.test(s)) return null;
      var pct = /^([\d.]+)\s*%\s*of\s*([\d.]+)$/.exec(s);
      if (pct) return +pct[1] / 100 * +pct[2];
      if (!/[+\-*/]/.test(s)) return null;
      var toks = s.replace(/x/g, "*").match(/\d*\.?\d+|[+\-*/()]/g);
      if (!toks) return null;
      var i = 0;
      function peek() { return toks[i]; }
      function expr() { var v = term(); while (peek() === "+" || peek() === "-") { var o = toks[i++]; var r = term(); v = o === "+" ? v + r : v - r; } return v; }
      function term() { var v = fac(); while (peek() === "*" || peek() === "/") { var o = toks[i++]; var r = fac(); v = o === "*" ? v * r : v / r; } return v; }
      function fac() { var tk = toks[i++]; if (tk === "-") return -fac(); if (tk === "(") { var v = expr(); i++; return v; } var n = parseFloat(tk); if (isNaN(n)) throw new Error("x"); return n; }
      try { var v = expr(); if (i !== toks.length || !isFinite(v)) return null; return Math.round(v * 1e8) / 1e8; } catch (e) { return null; }
    }
    function match(text, q) {
      var lt = text.toLowerCase(), lq = q.toLowerCase();
      var at = lt.indexOf(lq);
      if (at >= 0) return { score: at === 0 ? 3 : 2, html: esc(text.slice(0, at)) + "<mark>" + esc(text.slice(at, at + q.length)) + "</mark>" + esc(text.slice(at + q.length)) };
      var j = 0, out = "", hit = false;
      for (var k = 0; k < text.length; k++) {
        if (j < lq.length && lt[k] === lq[j]) { out += "<mark>" + esc(text[k]) + "</mark>"; j++; hit = true; } else out += esc(text[k]);
      }
      return j === lq.length && hit ? { score: 1, html: out } : null;
    }
    var rows = [];
    function render(items, sumVal) {
      results.innerHTML = "";
      rows = [];
      if (sumVal !== null && sumVal !== undefined) {
        var li = document.createElement("li");
        li.innerHTML = '<button type="button" class="res res--sum" role="option" data-sum="' + sumVal + '">' + icon("command") + "<span>= <b>" + esc(num(sumVal, { maximumFractionDigits: 8 })) + '</b></span><span class="chord"><small></small></span></button>';
        li.querySelector("small").textContent = t("sum_copy");
        results.appendChild(li);
        rows.push(li.firstChild);
      }
      var lastG = null;
      items.forEach(function (it) {
        if (it.a.group !== lastG) {
          lastG = it.a.group;
          var h = document.createElement("li");
          h.className = "sec-title"; h.setAttribute("role", "presentation");
          h.textContent = (t("groups") || {})[lastG] || lastG;
          results.appendChild(h);
        }
        var li2 = document.createElement("li");
        li2.setAttribute("role", "presentation");
        li2.innerHTML = '<button type="button" class="res" role="option" tabindex="-1" data-act="' + esc(it.a.id) + '">' + icon(ICON[it.a.id]) + "<span>" + it.html + "</span>" + chord(it.a.key) + "</button>";
        results.appendChild(li2);
        rows.push(li2.firstChild);
      });
      if (!rows.length) {
        var e = document.createElement("li");
        e.className = "res__empty"; e.textContent = t("no_results");
        results.appendChild(e);
      }
      rows.forEach(function (r, n) { r.id = "res-" + n; });
      select(rows.length ? 0 : -1);
    }
    function select(n) {
      S.sel = n;
      rows.forEach(function (r, k) { r.setAttribute("aria-selected", k === n ? "true" : "false"); });
      if (n >= 0 && rows[n]) { search.setAttribute("aria-activedescendant", rows[n].id); rows[n].scrollIntoView({ block: "nearest" }); }
      else search.removeAttribute("aria-activedescendant");
    }
    var tabNow = "apps";
    function showTab(id) {
      tabNow = id;
      $$("[data-tab]", stage).forEach(function (b) { b.setAttribute("aria-selected", b.getAttribute("data-tab") === id ? "true" : "false"); });
      if (search.value.trim()) return doSearch();
      if (id === "apps") { results.hidden = true; home.hidden = false; search.setAttribute("aria-expanded", "false"); return; }
      var groups = TABS[id] || [];
      var items = [];
      groups.forEach(function (g) { actions.filter(function (a) { return a.group === g; }).forEach(function (a) { items.push({ a: a, html: esc(title(a)) }); }); });
      home.hidden = true; results.hidden = false; search.setAttribute("aria-expanded", "true");
      render(items, null);
    }
    function doSearch() {
      var q = search.value.trim();
      if (!q) { showTab(tabNow); return; }
      var items = [];
      actions.forEach(function (a) {
        var m = match(title(a), q) || (lang() === "fa" ? match(a.title, q) : null);
        if (m) items.push({ a: a, html: m.html, score: m.score });
      });
      var order = ["apps", "setup", "switches", "style", "projects", "update", "tools", "install", "system", "keys"];
      items.sort(function (x, y) { return order.indexOf(x.a.group) - order.indexOf(y.a.group) || y.score - x.score; });
      home.hidden = true; results.hidden = false; search.setAttribute("aria-expanded", "true");
      render(items.slice(0, 24), sum(q));
    }
    function resetSearch() { search.value = ""; results.hidden = true; home.hidden = false; S.sel = -1; search.setAttribute("aria-expanded", "false"); }
    search.addEventListener("input", doSearch);
    search.addEventListener("keydown", function (e) {
      if (results.hidden) return;
      if (e.key === "ArrowDown") { e.preventDefault(); select(Math.min(rows.length - 1, S.sel + 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); select(Math.max(0, S.sel - 1)); }
      else if (e.key === "Enter" && rows[S.sel]) { e.preventDefault(); rows[S.sel].click(); }
    });
    results.addEventListener("click", function (e) {
      var s = e.target.closest("[data-sum]");
      if (s) { copyText(s.getAttribute("data-sum")); }
    });

    function runAction(id) {
      var a = actions.find(function (x) { return x.id === id; });
      var name = a ? title(a) : id;
      var panelMap = { "panel:wifi": "wifi", "panel:sound": "sound", "panel:display": "display", "panel:keys": "keys", "shell:themes": "themes-strip", "power:lock": "lock", "shell:launcher": "menu" };
      if (panelMap[id]) { open(panelMap[id]); return; }
      if (id === "app:terminal") { closeAll(true); focusWin(".win--term"); stage.focus(); return; }
      if (id === "app:editor") { closeAll(true); focusWin(".win--edit"); stage.focus(); return; }
      if (id === "app:files") { closeAll(true); goWs(2); stage.focus(); return; }
      if (id === "toggle:night") { closeAll(true); toggleSwitch("night"); stage.focus(); return; }
      if (id === "toggle:mic") { S.mic = S.mic ? 0 : 40; closeAll(true); showOsd("mic"); stage.focus(); return; }
      if (id.indexOf("toggle:") === 0) { closeAll(true); toast(t("demo_only", name)); stage.focus(); return; }
      closeAll(true);
      toast(t("opens", name));
      stage.focus();
    }

    // Themes strip: arrows try, Enter keeps, Esc puts back.
    function stripStep(d) {
      var i = themes.findIndex(function (x) { return x.id === current; });
      var n = (i + d + themes.length) % themes.length;
      applyTheme(themes[n].id, false);
      say(t("theme_now", themes[n].name));
    }

    // Lock.
    lockInput.addEventListener("input", function () { lockLine.style.setProperty("--w", Math.min(100, lockInput.value.length * 9) + "%"); });
    lockInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && lockInput.value) { e.preventDefault(); closeAll(true); say(t("unlocked")); stage.focus(); }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); lockInput.value = ""; lockLine.style.setProperty("--w", "0%"); }
    });

    // Keys: Alt stands for SUPER (and the logo key where the page gets it).
    stage.addEventListener("keydown", function (e) {
      if (e.defaultPrevented) return;
      var sup = e.altKey || (e.metaKey && !isMac);
      var code = e.code || "";
      var k = e.key;
      if (S.open === "themes-strip" && !sup) {
        var back = root.dir === "rtl";
        if (k === "ArrowRight" || k === "ArrowDown") { e.preventDefault(); stripStep(back ? -1 : 1); return; }
        if (k === "ArrowLeft" || k === "ArrowUp") { e.preventDefault(); stripStep(back ? 1 : -1); return; }
        if (k === "Enter") { e.preventDefault(); applyTheme(current, true); S.stripFrom = null; say(t("theme_kept", byId[current].name)); closeAll(true); stage.focus(); return; }
      }
      if (k === "Escape") {
        if (S.open === "menu" && search.value) { e.preventDefault(); search.value = ""; doSearch(); return; }
        if (S.open === "themes-strip") { say(t("theme_back", byId[kept].name)); }
        if (S.open) { e.preventDefault(); closeAll(); }
        return;
      }
      if (!sup) return;
      var hit = true;
      if (code === "Space") open("menu");
      else if (code === "Slash") open("keys");
      else if (e.ctrlKey && code === "KeyW") open("wifi");
      else if (e.ctrlKey && code === "KeyA") open("sound");
      else if (e.ctrlKey && code === "KeyD") open("display");
      else if (e.ctrlKey && code === "KeyL") open("lock");
      else if (e.shiftKey && code === "KeyT") open("themes-strip");
      else if (!e.ctrlKey && !e.shiftKey && /^Digit[1-3]$/.test(code)) { closeAll(true); goWs(+code.slice(5)); }
      else if (!e.ctrlKey && code === "Enter") runAction("app:terminal");
      else if (!e.ctrlKey && !e.shiftKey && code === "KeyN") runAction("app:editor");
      else if (!e.ctrlKey && !e.shiftKey && code === "KeyE") runAction("app:files");
      else hit = false;
      if (hit) { e.preventDefault(); e.stopPropagation(); }
    });

    // A tiny trap so Tab stays inside an open menu or lock.
    stage.addEventListener("keydown", function (e) {
      if (e.key !== "Tab" || !(S.open === "menu" || S.open === "lock")) return;
      var box = S.open === "menu" ? menu : lock;
      var f = $$("button:not([disabled]), input, [tabindex='0']", box).filter(function (x) { return x.offsetParent !== null; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });

    // Roving focus: the bar is one stop in the tab order, arrows move in it;
    // the menu's tabs move with Up and Down.
    function roving(box, sel, keysNext, keysPrev) {
      if (!box) return;
      var items = function () { return $$(sel, box).filter(function (x) { return x.offsetParent !== null; }); };
      items().forEach(function (b, i) { b.tabIndex = i === 0 ? 0 : -1; });
      box.addEventListener("keydown", function (e) {
        var list = items(), i = list.indexOf(document.activeElement);
        if (i < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
        var rtl = root.dir === "rtl";
        var n = -1;
        if (keysNext.indexOf(e.key) >= 0) n = (i + (rtl && /Left|Right/.test(e.key) ? -1 : 1) + list.length) % list.length;
        else if (keysPrev.indexOf(e.key) >= 0) n = (i - (rtl && /Left|Right/.test(e.key) ? -1 : 1) + list.length) % list.length;
        else if (e.key === "Home") n = 0;
        else if (e.key === "End") n = list.length - 1;
        if (n < 0) return;
        e.preventDefault();
        list.forEach(function (b, k) { b.tabIndex = k === n ? 0 : -1; });
        list[n].focus();
      });
      box.addEventListener("focusin", function (e) {
        var list = items();
        if (list.indexOf(e.target) >= 0) list.forEach(function (b) { b.tabIndex = b === e.target ? 0 : -1; });
      });
    }
    roving($(".bar", stage), "button", ["ArrowRight", "ArrowDown"], ["ArrowLeft", "ArrowUp"]);
    roving($(".menu__tabs", stage), "[data-tab]", ["ArrowDown"], ["ArrowUp"]);

    document.addEventListener("sv:lang", function () { paintApps(); paintKeys(); paintTime(); paintStatus(); pickNet(S.net); if (S.open === "menu") doSearch(); });
    paintStatus();
  }

  /* ---------- Start ---------- */
  buildRoom();
  applyTheme(current, false);
  if (lang() === "fa") applyLang("fa", false);
  document.addEventListener("sv:lang", function () { paintRelease(); paintRoom(); });
})();
