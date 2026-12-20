/* Simurvan site: one classic script, no build. It reads window.SV_DATA
   (themes and the menu's actions, copied from simurlabs/os) and
   window.SV_I18N (Persian words), and release.json for the download.
   The desktop demo is not here: it loads from assets/js/demo/ only when
   someone opens it. */
(function () {
  "use strict";

  var D = window.SV_DATA || { themes: [], actions: [] };
  var L = window.SV_I18N || { fa: {}, dyn: { en: {}, fa: {} }, themes_fa: {}, meta: { en: {}, fa: {} } };
  var root = document.documentElement;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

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
  $$("[data-i18n]").forEach(function (el) { var k = el.getAttribute("data-i18n"); if (enText[k] === undefined) enText[k] = el.innerHTML; });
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
    // The update terminal is English; its one line of help follows the page.
    var idle = $(".log__idle"); if (idle) idle.lang = fa ? "fa" : "en";
    enAttr.forEach(function (a) {
      var v = fa ? L.fa[a.key] : a.en;
      if (v !== undefined && v !== null) a.el.setAttribute(a.attr, v);
    });
    var m = L.meta[l] || L.meta.en;
    if (m.title) document.title = m.title;
    var md = $('meta[name="description"]');
    if (md && m.description) md.setAttribute("content", m.description);
    var lt = $("[data-lang-toggle]");
    if (lt) lt.setAttribute("aria-label", fa ? L.fa.lang_aria : "Read this site in Persian (\u0641\u0627\u0631\u0633\u06cc)");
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
  document.addEventListener("sv:lang", paintRelease);

  /* ---------- Themes ---------- */
  var themes = D.themes || [];
  var byId = {};
  themes.forEach(function (th) { byId[th.id] = th; });
  var current = byId[root.getAttribute("data-theme")] ? root.getAttribute("data-theme") : "sunset";
  function wallSrc(name, w, ext) { return "assets/img/wall/" + name + "-" + w + "." + ext; }
  function absUrl(p) { return new URL(p, document.baseURI).href; }
  function srcset(name, ext) { return [960, 1600, 2560].map(function (w) { return wallSrc(name, w, ext) + " " + w + "w"; }).join(", "); }
  function wallCss(name, w) {
    if (!name) return "none";
    return 'image-set(url("' + absUrl(wallSrc(name, w, "avif")) + '") type("image/avif"), url("' + absUrl(wallSrc(name, w, "webp")) + '") type("image/webp"))';
  }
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
  function variantWord(th) { return t(th.variant === "light" ? "light" : "dark"); }
  function themeName(th) { return lang() === "fa" && L.themes_name_fa && L.themes_name_fa[th.id] ? L.themes_name_fa[th.id] : th.name; }

  var heroPic = $("[data-wall]");
  var posterWall = $("[data-poster-wall]");
  function applyTheme(id, persist) {
    var th = byId[id];
    if (!th) return;
    current = id;
    root.setAttribute("data-theme", id);
    var tc = $('meta[name="theme-color"]');
    if (tc) tc.setAttribute("content", th.colors.base);
    if (persist) store("sv-theme", id);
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
    if (posterWall) posterWall.style.setProperty("--wall", wallCss(th.wallpaper, window.innerWidth < 900 ? 960 : 1600));
    $$("[data-theme-name]").forEach(function (el) { el.textContent = themeName(th); });
    paintQuick();
    paintRoomRow();
    document.dispatchEvent(new CustomEvent("sv:theme", { detail: { id: id } }));
  }
  window.SVSite = {
    applyTheme: function (id, persist) { applyTheme(id, persist !== false); },
    theme: function () { return current; },
    lang: lang,
    themes: themes
  };

  /* The bar's Themes cell: a panel right above it, like every cell in Simurvan. */
  var quickBtn = $("[data-theme-cell]"), quickPanel = $("[data-theme-panel]"), quickList = $("[data-theme-quick]");
  function swatchBar(th) {
    var c = th.colors;
    return '<span class="qt__sw" aria-hidden="true"><i style="background:' + c.base + '"></i><i style="background:' + c.surface + '"></i><i style="background:' + c.accent + '"></i><i style="background:' + c.turquoise + '"></i><i style="background:' + c.text + '"></i></span>';
  }
  function buildQuick() {
    if (!quickList) return;
    quickList.innerHTML = "";
    themes.forEach(function (th) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "qt";
      b.setAttribute("role", "radio");
      b.setAttribute("data-quick", th.id);
      b.innerHTML = swatchBar(th) + '<span class="qt__name"></span><span class="qt__v"></span>';
      b.addEventListener("click", function () { applyTheme(th.id, true); toast(t("theme_kept", themeName(th))); });
      quickList.appendChild(b);
    });
    paintQuick();
  }
  function paintQuick() {
    if (!quickList) return;
    $$("[data-quick]", quickList).forEach(function (b) {
      var th = byId[b.getAttribute("data-quick")];
      var on = th.id === current;
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
      b.querySelector(".qt__name").innerHTML = themeName(th) + "<small></small>";
      b.querySelector("small").textContent = desc(th);
      b.querySelector(".qt__v").textContent = variantWord(th);
    });
  }
  function setQuick(open) {
    if (!quickBtn || !quickPanel) return;
    quickPanel.hidden = !open;
    quickBtn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) { var on = $('[aria-checked="true"]', quickPanel); if (on) on.focus(); }
  }
  if (quickBtn) {
    quickBtn.addEventListener("click", function () { setQuick(quickPanel.hidden); });
    document.addEventListener("click", function (e) {
      if (quickPanel && !quickPanel.hidden && !quickPanel.contains(e.target) && !quickBtn.contains(e.target)) setQuick(false);
    });
    quickPanel.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { setQuick(false); quickBtn.focus(); return; }
      var items = $$(".qt", quickPanel), at = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        var n = items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length];
        if (n) n.focus();
      }
    });
  }

  /* ---------- The Themes room ---------- */
  var room = $("[data-room]");
  var tv = $("[data-tv]"), tvWall = $("[data-tv-wall]"), rowEl = $("[data-room-row]");
  var shown = current;
  function paintStage(id) {
    var th = byId[id];
    if (!th || !tv) return;
    shown = id;
    tv.setAttribute("data-theme", id);
    if (tvWall) tvWall.style.setProperty("--tvwall", wallCss(th.wallpaper, window.innerWidth < 700 ? 960 : 1600));
    $$("[data-tv-name]", tv).forEach(function (el) { el.textContent = id; });
    var nm = $("[data-room-name]"); if (nm) nm.textContent = themeName(th);
    var ds = $("[data-room-desc]"); if (ds) ds.textContent = desc(th) + "  \u00b7  " + variantWord(th) + (id === current ? "  \u00b7  " + t("in_use") : "");
    var sw = $("[data-swatch]");
    if (sw) {
      var groups = [["g_back", ["base", "surface", "raised", "border"]], ["g_words", ["text", "subtext", "muted"]], ["g_accent", ["accent", "accent_soft", "turquoise"]], ["g_signal", ["success", "warning", "danger"]]];
      sw.innerHTML = groups.map(function (g) {
        return '<li class="swatch__g"><span class="swatch__h">' + t(g[0]) + '</span><ol class="swatch__row">' + g[1].map(function (r) {
          return '<li><i style="--sw:' + th.colors[r] + '"></i><span><b>' + (t("roles")[r] || r) + "</b><code>" + th.colors[r] + "</code></span></li>";
        }).join("") + "</ol></li>";
      }).join("");
    }
    var rt = $("[data-room-ratio]");
    if (rt) {
      var c = th.colors;
      var a = Math.min(ratio(c.text, c.base), ratio(c.text, c.surface), ratio(c.text, c.raised));
      var m = Math.min(ratio(c.muted, c.base), ratio(c.muted, c.surface), ratio(c.muted, c.raised));
      rt.textContent = t("ratio_line").replace("{a}", num(a, { maximumFractionDigits: 1 })).replace("{m}", num(m, { maximumFractionDigits: 1 }));
    }
    paintRoomRow();
  }
  function tryOn(id, focus) {
    if (!byId[id] || id === shown) return;
    var go = function () { paintStage(id); };
    if (document.startViewTransition && !reduced.matches) document.startViewTransition(go);
    else go();
    if (focus) { var b = $('[data-tc="' + id + '"]', rowEl); if (b) b.focus(); }
    say(themeName(byId[id]));
  }
  function buildRoomRow() {
    if (!rowEl) return;
    rowEl.innerHTML = "";
    themes.forEach(function (th) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "tc";
      b.setAttribute("role", "radio");
      b.setAttribute("data-tc", th.id);
      b.innerHTML = '<span class="tc__desk" data-theme="' + th.id + '" aria-hidden="true"><i class="tc__w1"></i><i class="tc__w2"></i><i class="tc__bar"></i></span><span class="tc__name"><span data-n></span><small data-v></small></span><span class="tc__worn" data-w></span>';
      var desk = b.querySelector(".tc__desk");
      if (th.wallpaper) desk.style.setProperty("--twall", 'image-set(url("' + absUrl(wallSrc(th.wallpaper, 480, "avif")) + '") type("image/avif"), url("' + absUrl(wallSrc(th.wallpaper, 480, "webp")) + '") type("image/webp"))');
      b.addEventListener("click", function () { tryOn(th.id); });
      b.addEventListener("dblclick", function () { keep(); });
      rowEl.appendChild(b);
    });
    paintRoomRow();
  }
  function paintRoomRow() {
    if (!rowEl) return;
    $$("[data-tc]", rowEl).forEach(function (b) {
      var th = byId[b.getAttribute("data-tc")];
      var on = th.id === shown;
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
      b.setAttribute("aria-label", themeName(th) + ", " + desc(th) + ", " + variantWord(th) + (th.id === current ? ", " + t("in_use") : ""));
      b.querySelector("[data-n]").textContent = themeName(th);
      b.querySelector("[data-v]").textContent = variantWord(th);
      b.querySelector("[data-w]").textContent = th.id === current ? t("in_use") : "";
    });
  }
  function keep() {
    applyTheme(shown, true);
    paintStage(shown);
    toast(t("theme_kept", themeName(byId[shown])));
  }
  function putBack() {
    var mine = store("sv-theme") || "sunset";
    if (!byId[mine]) mine = "sunset";
    applyTheme(mine, false);
    if (shown !== mine) tryOn(mine); else paintStage(mine);
    toast(t("theme_back", themeName(byId[mine])));
  }
  function step(d) {
    var i = themes.findIndex(function (x) { return x.id === shown; });
    tryOn(themes[(i + d + themes.length) % themes.length].id, true);
  }
  if (room) {
    buildRoomRow();
    paintStage(current);
    var kb = $("[data-room-keep]"), bb = $("[data-room-back]");
    if (kb) kb.addEventListener("click", keep);
    if (bb) bb.addEventListener("click", putBack);
    rowEl.addEventListener("keydown", function (e) {
      var rtl = root.dir === "rtl";
      var k = e.key;
      if (k === "ArrowRight" || k === "ArrowDown") { e.preventDefault(); step(rtl && k === "ArrowRight" ? -1 : 1); }
      else if (k === "ArrowLeft" || k === "ArrowUp") { e.preventDefault(); step(rtl && k === "ArrowLeft" ? 1 : -1); }
      else if (k === "Home") { e.preventDefault(); tryOn(themes[0].id, true); }
      else if (k === "End") { e.preventDefault(); tryOn(themes[themes.length - 1].id, true); }
      else if (k === "Enter") { e.preventDefault(); keep(); }
      else if (k === "Escape") { e.preventDefault(); putBack(); }
    });
    // Swipe the stage to try the next or the previous theme.
    var stageEl = $("[data-room-stage]"), sx = null, sy = 0;
    if (stageEl) {
      stageEl.addEventListener("pointerdown", function (e) { sx = e.clientX; sy = e.clientY; });
      stageEl.addEventListener("pointerup", function (e) {
        if (sx === null) return;
        var dx = e.clientX - sx, dy = e.clientY - sy;
        sx = null;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) step((dx < 0) !== (root.dir === "rtl") ? 1 : -1);
      });
      stageEl.addEventListener("pointercancel", function () { sx = null; });
    }
    document.addEventListener("sv:lang", function () { paintStage(shown); });
  }
  buildQuick();
  applyTheme(current, false);

  /* ---------- The bar: chapters, the reading line, the clock ---------- */
  var sbar = $("[data-sbar]");
  var progress = $("[data-progress]");
  var chapterLinks = $$("[data-ch]");
  var chTitle = $("[data-ch-title]");
  var chapters = $$("[data-chapter]");
  var readTick = false;
  function readLine() {
    readTick = false;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    if (progress) progress.style.setProperty("--read", p.toFixed(4));
  }
  window.addEventListener("scroll", function () { if (!readTick) { readTick = true; requestAnimationFrame(readLine); } }, { passive: true });
  window.addEventListener("resize", readLine);
  readLine();
  var hereCh = -1;
  function setChapter(n) {
    if (n === hereCh) return;
    hereCh = n;
    chapterLinks.forEach(function (a) {
      var k = +a.getAttribute("data-ch");
      if (k === n) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
      a.classList.toggle("is-read", k < n);
    });
    chapters.forEach(function (s) { s.classList.toggle("is-here", +s.getAttribute("data-chapter") === n); });
    if (chTitle) {
      var a = chapterLinks.filter(function (x) { return +x.getAttribute("data-ch") === n; })[0];
      chTitle.textContent = a ? (t("chapters")[n - 1] || "") : "Simurvan";
    }
  }
  function chapterLabels() {
    chapterLinks.forEach(function (a) {
      var n = +a.getAttribute("data-ch");
      a.setAttribute("aria-label", num(n) + ". " + (t("chapters")[n - 1] || ""));
      a.querySelector("span").textContent = num(n);
    });
    var cur = hereCh; hereCh = -2; setChapter(cur);
  }
  if ("IntersectionObserver" in window) {
    var chIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) setChapter(+e.target.getAttribute("data-chapter")); });
    }, { rootMargin: "-40% 0px -55% 0px" });
    chapters.forEach(function (s) { chIO.observe(s); });
  }
  chapterLabels();
  document.addEventListener("sv:lang", chapterLabels);

  var clockEls = $$("[data-clock]"), dateEls = $$("[data-date]");
  function tick() {
    var d = new Date();
    var hh = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    var fa = lang() === "fa";
    // The bar's two calendars (shell/services/Clock.qml): "ddd d MMM", or
    // the Persian calendar's day, date and month.
    var date = fa
      ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long" }).format(d)
      : new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(d).replace(",", "");
    var en = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(d).replace(",", "");
    // The desktop pictures (the Themes room's preview) are the OS, which is
    // English whatever the page is in; the page's own bar follows the page.
    clockEls.forEach(function (el) { el.textContent = fa && !el.closest("[lang=en]") ? num(d.getHours(), { minimumIntegerDigits: 2 }) + ":" + num(d.getMinutes(), { minimumIntegerDigits: 2 }) : hh; });
    dateEls.forEach(function (el) { el.textContent = el.closest("[lang=en]") ? en : date; });
    var pc = $("[data-poster-clock]"); if (pc) pc.textContent = hh;
  }
  tick();
  setInterval(tick, 15000);
  document.addEventListener("sv:lang", tick);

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
  parallax();

  /* ---------- The glide in ----------
     Only what is still below the fold when reading starts waits for it,
     so nothing already on screen ever blinks out. */
  if ("IntersectionObserver" in window && !reduced.matches) {
    var armed = false;
    var arm = function () {
      if (armed) return;
      armed = true;
      var vh = window.innerHeight;
      var targets = $$(".chap, .try, .upd, .trio > div, .file, .room__stage, .room__info, .spec__col, .dlx, .phases li, .join").filter(function (el) {
        return el.getBoundingClientRect().top > vh;
      });
      targets.forEach(function (el, i) { el.classList.add("glide"); if (el.matches(".trio > div, .spec__col, .phases li")) el.style.setProperty("--delay", (Array.prototype.indexOf.call(el.parentNode.children, el) * 70) + "ms"); });
      root.classList.add("glide-ready");
      var gio = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("is-in"); gio.unobserve(e.target); } });
      }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
      targets.forEach(function (el) { gio.observe(el); });
    };
    window.addEventListener("scroll", arm, { passive: true, once: true });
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
    else if (what === "toml") text = $$("[data-toml] .ln").map(function (ln) { var c = ln.cloneNode(true); var nr = c.querySelector(".nv__nr"); if (nr) nr.remove(); return c.textContent.replace(/\u00a0/g, " ").replace(/^ $/, ""); }).join("\n");
    else if (/^cmd\d$/.test(what)) text = $('[data-cmd="' + what.slice(3) + '"]').textContent;
    if (!text) return;
    copyText(text.trim() + "\n");
    var use = b.querySelector("use");
    if (use) { use.setAttribute("href", "#i-check"); setTimeout(function () { use.setAttribute("href", "#i-clipboard"); }, 1600); }
  });

  /* ---------- One file ---------- */
  var noteKey = $("[data-file-key]"), noteDesc = $("[data-file-desc]"), nvPos = $("[data-nv-pos]");
  var lines = $$("button.ln");
  var activeLine = lines[0];
  function showLine(b) {
    if (!b) return;
    activeLine = b;
    lines.forEach(function (x) { x.classList.toggle("is-on", x === b); });
    if (noteKey) noteKey.textContent = b.getAttribute("data-k");
    if (noteDesc) { noteDesc.removeAttribute("data-i18n"); noteDesc.textContent = t(b.getAttribute("data-d")); }
    if (nvPos) nvPos.textContent = b.querySelector(".nv__nr").textContent + ":1";
  }
  lines.forEach(function (b, i) {
    b.setAttribute("aria-describedby", "file-desc");
    b.addEventListener("pointerenter", function () { showLine(b); });
    b.addEventListener("focus", function () { showLine(b); });
    b.addEventListener("click", function () { showLine(b); });
    // j and k move between the lines, as in the editor.
    b.addEventListener("keydown", function (e) {
      var d = e.key === "j" || e.key === "ArrowDown" ? 1 : e.key === "k" || e.key === "ArrowUp" ? -1 : 0;
      if (!d) return;
      var n = lines[i + d];
      if (n) { e.preventDefault(); n.focus(); }
    });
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
    var endTitle = $("[data-end-title]", upd);
    var wait = function (ms) { return new Promise(function (r) { setTimeout(r, reduced.matches ? 60 : ms); }); };
    var line = function (text, cls) {
      var p = document.createElement("p");
      if (cls) p.className = "log__" + cls;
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
      var cmd = document.createElement("p");
      cmd.className = "log__cmd";
      cmd.innerHTML = '<span class="t-mute">~ </span><span class="t-acc">\u203a</span> sudo simurvan update';
      log.appendChild(cmd);
      // What `simurvan update` prints is the OS's own English, as in the demo.
      var lg = L.dyn.en.log;
      var seq = [["checks", lg.checks], ["fetch", lg.fetch], ["before", lg.before], ["snap1", lg.snap1], ["apply", lg.apply], ["snap2", lg.snap2]];
      var chain = Promise.resolve();
      var n = 0;
      seq.forEach(function (s) {
        chain = chain.then(function () { mark2(s[0], "is-run"); return wait(620); }).then(function () {
          mark2(s[0], "is-ok"); n += 1; line("[" + n + "/7] " + s[1], "ok");
        });
      });
      chain = chain.then(function () { mark2("after", "is-run"); return wait(900); }).then(function () {
        if (kind === "good") {
          mark2("after", "is-ok"); line("[7/7] " + lg.after_ok, "ok");
          return wait(500).then(function () {
            line(lg.kept, "dim");
            mark2("end", "is-ok");
            if (endTitle) endTitle.textContent = t("end_kept");
            line(lg.end_ok, "end");
          });
        }
        mark2("after", "is-fail"); line("[7/7] " + lg.after_bad, "bad");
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
    document.addEventListener("sv:lang", function () { if (endTitle && !running) endTitle.textContent = lang() === "fa" ? L.fa.st_end : "Kept, or undone"; });
  }

  /* ---------- The demo: loaded only when it is opened ---------- */
  var demoLoad = null;
  function loadDemo() {
    if (demoLoad) return demoLoad;
    var add = function (tag, attrs) {
      return new Promise(function (ok, bad) {
        var el = document.createElement(tag);
        Object.keys(attrs).forEach(function (k) { el[k] = attrs[k]; });
        el.onload = ok; el.onerror = bad;
        document.head.appendChild(el);
      });
    };
    demoLoad = Promise.all([
      add("link", { rel: "stylesheet", href: "assets/css/demo.css" }),
      add("script", { src: "assets/js/demo/os-data.js" })
    ]).then(function () { return add("script", { src: "assets/js/demo/demo.js" }); });
    return demoLoad;
  }
  var tryStage = $("[data-try-stage]"), demoHost = $("[data-demo-host]");
  function openDemo(mode, btn) {
    if (btn) btn.setAttribute("aria-busy", "true");
    // Full screen must be asked for inside the click, before anything loads.
    var fsRoot = null;
    if (mode === "full") {
      fsRoot = document.createElement("div");
      fsRoot.className = "svd-full";
      fsRoot.lang = "en"; fsRoot.dir = "ltr";
      document.body.appendChild(fsRoot);
      root.style.overflow = "hidden";
      var req = fsRoot.requestFullscreen || fsRoot.webkitRequestFullscreen;
      if (req) { try { var p = req.call(fsRoot, { navigationUI: "hide" }); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    }
    loadDemo().then(function () {
      if (btn) btn.removeAttribute("aria-busy");
      if (mode === "inline") {
        tryStage.classList.add("is-inline");
        demoHost.hidden = false;
      }
      window.SVDemo.open({
        mode: mode,
        host: mode === "full" ? fsRoot : demoHost,
        // The demo is the OS, and the OS speaks English: it stays English and
        // left to right whatever language the page around it is in.
        lang: "en",
        theme: current,
        t: function (k) { return L.demo && L.demo.en[k] !== undefined ? L.demo.en[k] : k; },
        themeName: function (id) { return byId[id] ? byId[id].name : id; },
        themeDesc: function (id) { return byId[id] ? byId[id].description : ""; },
        applyTheme: function (id) { applyTheme(id, true); },
        onClose: function () {
          root.style.overflow = "";
          if (fsRoot && fsRoot.parentNode) fsRoot.parentNode.removeChild(fsRoot);
          if (mode === "inline") { tryStage.classList.remove("is-inline"); demoHost.hidden = true; demoHost.innerHTML = ""; }
          var back = $('[data-try="' + mode + '"]', tryStage) || $('[data-try="full"]');
          if (back) back.focus();
        }
      });
    }, function () {
      if (btn) btn.removeAttribute("aria-busy");
      root.style.overflow = "";
      if (fsRoot && fsRoot.parentNode) fsRoot.parentNode.removeChild(fsRoot);
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen();
      toast(t("demo_failed"));
    });
  }
  $$("[data-try]").forEach(function (b) {
    b.addEventListener("click", function () { openDemo(b.getAttribute("data-try"), b); });
  });
  // Warm the demo's files when the pointer heads for a Try button.
  $$("[data-try]").forEach(function (b) { b.addEventListener("pointerenter", function () { loadDemo().catch(function () {}); }, { once: true }); });

  if (lang() === "fa") applyLang("fa", false);
})();
