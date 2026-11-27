/*
 * Tier-Giftampel – Oberfläche der Web-App (iPhone-Version „light“).
 * Seiten: Start, Giftliste, Eintrag, Scannen, Produkt, Notfall, Info.
 * Alle Daten bleiben im Handy (localStorage). Nur der Strichcode geht an Open Food Facts.
 */
(function () {
  "use strict";

  var WEB = "https://tier-giftampel.github.io/giftampel/";
  var VERSION = "1.0";
  var LANG_NAMES = ["Deutsch", "English", "Italiano", "Türkçe", "Ελληνικά"];
  var LANG_SHORT = ["DE", "EN", "IT", "TR", "EL"];
  var ANCHORS = ["#deutsch", "#english", "#italiano", "#turkce", "#ellinika"];
  var COLORS = { "2": "var(--rot)", "1": "var(--gelb)", "0": "var(--gruen)", "-1": "var(--grau)" };
  var RAW = { "2": "#D32F2F", "1": "#F9A825", "0": "#2E7D32", "-1": "#78909C" };

  var S = null;           // Texte
  var view = document.getElementById("view");
  var barTitle = document.getElementById("barTitle");
  var btnBack = document.getElementById("btnBack");
  var btnLang = document.getElementById("btnLang");
  var dlg = document.getElementById("dlg");
  var scanner = null;
  var products = {};      // gescannte Produkte dieser Sitzung (Code → Produkt)
  var listState = { q: "", level: -1, area: -1, shown: 60 };

  // ------------------------------------------------------------ Speicher (nur auf diesem Handy)

  function load(k, def) { try { var v = localStorage.getItem("giftampel_" + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } }
  function save(k, v) { try { localStorage.setItem("giftampel_" + k, JSON.stringify(v)); } catch (e) { /* voll oder privat */ } }

  function detectLang() {
    var l = (navigator.language || "de").toLowerCase().slice(0, 2);
    var i = Db.LANG_CODES.indexOf(l);
    return i >= 0 ? i : Db.EN;
  }
  function animal() { return load("tier", Db.HUND); }
  function setAnimal(a) { save("tier", a); }

  // ------------------------------------------------------------ Texte

  function T(key) {
    var arr = S.strings[key];
    if (!arr) return key;
    var s = arr[Db.lang];
    if (!s) s = Db.lang >= Db.TR && arr[Db.EN] ? arr[Db.EN] : arr[Db.DE];
    for (var i = 1; i < arguments.length; i++) s = s.split("{" + i + "}").join(String(arguments[i]));
    return s;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function levelWord(l) { return T(l === 2 ? "v_red" : l === 1 ? "v_yellow" : l === 0 ? "v_green" : "v_unknown"); }
  function animalName(a) { return T(a === Db.HUND ? "dog" : "cat"); }
  function animalPlural(a) { return T(a === Db.HUND ? "dogs" : "cats"); }
  function dot(l, small) {
    return '<i class="dot' + (small ? " s" : "") + (l < 0 && small ? " ring" : "") + '" style="background:' + COLORS[String(l)] + '"></i>';
  }

  function h(html) { view.innerHTML = html; window.scrollTo(0, 0); }

  function setBar(title, back) {
    barTitle.textContent = title;
    btnBack.hidden = !back;
    btnLang.textContent = LANG_SHORT[Db.lang];
    document.documentElement.lang = Db.LANG_CODES[Db.lang];
  }

  // ------------------------------------------------------------ Navigation

  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
  btnBack.addEventListener("click", function () {
    if (history.length > 1) history.back(); else go("#start");
  });
  window.addEventListener("hashchange", route);

  function route() {
    if (scanner) { scanner.stop(); scanner = null; }
    var hsh = location.hash.replace(/^#/, "");
    var parts = hsh.split("/");
    switch (parts[0]) {
      case "liste": return showList();
      case "eintrag": return showEntry(parseInt(parts[1], 10));
      case "scan": return showScan();
      case "produkt": return showProduct(decodeURIComponent(parts[1] || ""));
      case "notfall": return showEmergency();
      case "info": return showInfo();
      default: return showHome();
    }
  }

  // ------------------------------------------------------------ Dialoge

  function openDlg(html, onReady) {
    dlg.firstElementChild.innerHTML = html;
    dlg.hidden = false;
    if (onReady) onReady(dlg.firstElementChild);
  }
  function closeDlg() { dlg.hidden = true; dlg.firstElementChild.innerHTML = ""; }
  dlg.addEventListener("click", function (e) { if (e.target === dlg && load("hinweis_ok", false)) closeDlg(); });

  btnLang.addEventListener("click", function () {
    var html = '<h2>' + esc(T("menu_language")) + '</h2><div class="langlist">';
    for (var i = 0; i < LANG_NAMES.length; i++)
      html += '<button data-l="' + i + '" class="' + (i === Db.lang ? "on" : "") + '">' + LANG_NAMES[i] + '</button>';
    html += '</div><button class="btn" data-x>' + esc(T("close")) + '</button>';
    openDlg(html, function (box) {
      box.addEventListener("click", function (e) {
        var b = e.target.closest("button");
        if (!b) return;
        if (b.hasAttribute("data-l")) { Db.lang = parseInt(b.getAttribute("data-l"), 10); save("sprache", Db.lang); closeDlg(); route(); }
        else closeDlg();
      });
    });
  });

  function showDisclaimer(first) {
    var html = '<h2>' + esc(T(first ? "disclaimer_first_title" : "menu_disclaimer")) + '</h2>'
      + '<p class="pre small">' + esc(T("disclaimer_text")) + '</p>'
      + '<button class="btn prim" data-ok>' + esc(T(first ? "disclaimer_accept" : "close")) + '</button>';
    openDlg(html, function (box) {
      box.querySelector("[data-ok]").addEventListener("click", function () { save("hinweis_ok", true); closeDlg(); });
    });
  }

  // ------------------------------------------------------------ Hund/Katze

  function animalSwitch() {
    var a = animal();
    return '<div class="animal" role="group">'
      + '<button data-a="0" class="' + (a === 0 ? "on" : "") + '">🐶 ' + esc(animalName(0)) + '</button>'
      + '<button data-a="1" class="' + (a === 1 ? "on" : "") + '">🐱 ' + esc(animalName(1)) + '</button></div>';
  }
  function wireAnimal(after) {
    view.querySelectorAll(".animal button").forEach(function (b) {
      b.addEventListener("click", function () { setAnimal(parseInt(b.getAttribute("data-a"), 10)); after(); });
    });
  }

  // ------------------------------------------------------------ Start

  function isStandalone() {
    return window.navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  }

  function showHome() {
    setBar(T("app_name"), false);
    var html = '<div class="hero"><h2>🐶 ' + esc(T("home_title")) + ' 🐱</h2><p>' + esc(T("home_sub")) + '</p></div>'
      + '<div class="tiles">'
      + '<button class="tile scan" data-go="#scan"><span class="ic">📷</span>' + esc(T("scan").replace("📷", "").trim()) + '</button>'
      + '<button class="tile sos" data-go="#notfall"><span class="ic">🆘</span>' + esc(T("menu_emergency").replace("🆘", "").trim()) + '</button>'
      + '<button class="tile wide" data-go="#liste"><span class="ic">📖</span>' + esc(T("lookup_head")) + '</button>'
      + '<button class="tile wide" data-go="#info"><span class="ic">ℹ️</span>' + esc(T("w_info").replace("ℹ️", "").trim()) + '</button>'
      + '</div>';
    if (!isStandalone() && /iPhone|iPad|iPod/.test(navigator.userAgent)) html += '<p class="hint">📲 ' + esc(T("w_install")) + '</p>';
    html += '<p class="note">' + esc(T("w_lite")) + '</p>'
      + '<p class="foot">' + esc(T("footer")) + '</p>';
    h(html);
    view.querySelectorAll("[data-go]").forEach(function (b) { b.addEventListener("click", function () { go(b.getAttribute("data-go")); }); });
  }

  // ------------------------------------------------------------ Giftliste

  function showList() {
    setBar(T("lookup_head"), true);
    var areas = [["area_all", -1], ["area_food", 0], ["area_plants", 1], ["area_household", 2], ["area_meds", 3]];
    var levels = [["filter_all", -1], ["filter_red", 2], ["filter_yellow", 1], ["filter_green", 0]];
    var html = animalSwitch()
      + '<div class="search"><input id="q" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="' + esc(T("search_hint")) + '" value="' + esc(listState.q) + '">'
      + '<button class="clr" id="clr" aria-label="×">×</button></div>'
      + '<div class="chips" id="areas">';
    areas.forEach(function (a) { html += '<button class="chip' + (listState.area === a[1] ? " on" : "") + '" data-area="' + a[1] + '">' + esc(T(a[0])) + '</button>'; });
    html += '</div><div class="chips" id="levels">';
    levels.forEach(function (l) {
      html += '<button class="chip' + (listState.level === l[1] ? " on" : "") + '" data-level="' + l[1] + '">'
        + (l[1] >= 0 ? '<i class="d" style="background:' + COLORS[String(l[1])] + '"></i>' : "") + esc(T(l[0])) + '</button>';
    });
    html += '</div><div class="count" id="count"></div><div id="res"></div><p class="foot">' + esc(T("footer")) + '</p>';
    h(html);
    var q = document.getElementById("q"), timer = null;
    q.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () { listState.q = q.value; listState.shown = 60; renderList(); }, 150);
    });
    q.addEventListener("keydown", function (e) { if (e.key === "Enter") q.blur(); });
    document.getElementById("clr").addEventListener("click", function () { q.value = ""; listState.q = ""; listState.shown = 60; renderList(); q.focus(); });
    view.querySelectorAll("[data-area]").forEach(function (b) {
      b.addEventListener("click", function () { listState.area = parseInt(b.getAttribute("data-area"), 10); listState.shown = 60; showList(); });
    });
    view.querySelectorAll("[data-level]").forEach(function (b) {
      b.addEventListener("click", function () { listState.level = parseInt(b.getAttribute("data-level"), 10); listState.shown = 60; showList(); });
    });
    wireAnimal(showList);
    renderList();
  }

  function renderList() {
    var a = animal();
    var res = Db.search(listState.q, a, listState.level, listState.area);
    document.getElementById("count").textContent = T("count", res.length, animalPlural(a));
    var html = '<div class="list">';
    var n = Math.min(res.length, listState.shown);
    for (var i = 0; i < n; i++) {
      var e = res[i];
      html += '<div class="row" data-i="' + e.index + '">' + dot(e.level[a]) + '<div class="t"><div class="n">' + esc(e.name()) + '</div><div class="c">'
        + esc(e.categoryName()) + '</div></div><span class="arr">›</span></div>';
    }
    if (res.length > n) html += '<button class="more" id="more">+ ' + (res.length - n) + '</button>';
    html += '</div>';
    if (res.length === 0) html = '';
    var box = document.getElementById("res");
    box.innerHTML = html;
    box.querySelectorAll(".row").forEach(function (r) {
      r.addEventListener("click", function () { go("#eintrag/" + r.getAttribute("data-i")); });
    });
    var more = document.getElementById("more");
    if (more) more.addEventListener("click", function () { listState.shown += 100; renderList(); });
  }

  // ------------------------------------------------------------ Ampel

  function ampel(level) {
    var html = '<div class="ampel" aria-hidden="true">';
    if (level < 0) {
      html += '<i style="background:#3a4449"></i><span class="q">?</span><i style="background:#3a4449"></i>';
    } else {
      [2, 1, 0].forEach(function (l) {
        var on = l === level;
        html += '<i class="' + (on ? "on" : "") + '" style="background:' + (on ? RAW[String(l)] : mix(RAW[String(l)])) + '"></i>';
      });
    }
    return html + '</div>';
  }
  function mix(hex) { // Farbe abgedunkelt wie AmpelView.blend(…, 0.78)
    var c = parseInt(hex.slice(1), 16), r = c >> 16, g = (c >> 8) & 255, b = c & 255, f = 0.78;
    var R = Math.round(r * (1 - f) + 0x1E * f), G = Math.round(g * (1 - f) + 0x27 * f), B = Math.round(b * (1 - f) + 0x2C * f);
    return "rgb(" + R + "," + G + "," + B + ")";
  }

  function verdictCard(level, sub) {
    return '<div class="card verdict">' + ampel(level) + '<div class="big" style="color:' + COLORS[String(level)] + '">' + esc(levelWord(level))
      + '</div><div class="sub">' + esc(sub) + '</div></div>';
  }

  function verdictSub(level, isProduct, nonFood, a) {
    switch (level) {
      case 2: return T(nonFood ? "sub_red_other" : "sub_red");
      case 1: return T(nonFood ? "sub_yellow_other" : "sub_yellow");
      case 0: return nonFood ? T("sub_green_other") : (isProduct ? T("sub_green_product", animalPlural(a)) : T("sub_green_entry"));
      default: return T("sub_unknown");
    }
  }
  function isNonFood(e) { return e != null && Db.areaOf(e.category) !== Db.AREA_FOOD; }

  // ------------------------------------------------------------ Eintrag aus der Giftliste

  function showEntry(idx) {
    var e = Db.entries[idx];
    if (!e) return go("#liste");
    setBar(T("result_title"), true);
    var a = animal(), lvl = e.level[a];
    var both = '';
    for (var k = 0; k < 2; k++) both += '<span>' + dot(e.level[k], true) + esc(T("level_for", animalName(k), levelWord(e.level[k]).toLowerCase())) + '</span>';
    h(animalSwitch()
      + '<div class="card"><h2>' + esc(e.name()) + '</h2><div class="muted small">' + esc(e.categoryName()) + '</div></div>'
      + verdictCard(lvl, verdictSub(lvl, false, isNonFood(e), a))
      + '<div class="card"><h3>' + esc(T("why")) + '</h3><p class="pre" style="margin:6px 0 0">' + esc(e.infoFor(a)) + '</p><div class="both">' + both + '</div></div>'
      + (lvl === 2 ? emergencyBox() : "")
      + '<p class="foot">' + esc(T("footer")) + '</p>');
    wireAnimal(function () { showEntry(idx); });
    wireEmergency();
  }

  // ------------------------------------------------------------ Notfall-Kasten (auf Ergebnisseiten)

  function contacts() {
    var c = load("kontakte", null);
    if (!Array.isArray(c) || c.length !== 3) c = [{}, {}, {}];
    return c;
  }
  var C_TITLES = ["c_vet", "c_emergency", "c_poison"];

  function telHref(p) { return "tel:" + String(p).replace(/[^\d+]/g, ""); }

  function emergencyBox() {
    var c = contacts(), btns = '';
    for (var i = 0; i < 3; i++) if (c[i].phone)
      btns += '<a class="btn red" href="' + esc(telHref(c[i].phone)) + '">📞 ' + esc(T(C_TITLES[i])) + (c[i].name ? " – " + esc(c[i].name) : "") + '</a>';
    if (!btns) btns = '<button class="btn" data-go="#notfall">' + esc(T("menu_emergency")) + '</button>';
    return '<div class="sos"><h2>' + esc(T("emergency_title")) + '</h2><p>' + esc(T("emergency_text")) + '</p>' + btns + '</div>';
  }
  function wireEmergency() {
    view.querySelectorAll(".sos [data-go]").forEach(function (b) { b.addEventListener("click", function () { go(b.getAttribute("data-go")); }); });
  }

  // ------------------------------------------------------------ Scannen

  function showScan() {
    setBar(T("scan").replace("📷", "").trim(), true);
    h('<div class="cam"><video id="vid" playsinline muted autoplay></video><div class="frame"></div><div class="laser"></div><div class="ctext" id="ctext">' + esc(T("scan_hint")) + '</div></div>'
      + '<div class="btnrow" id="torchrow" hidden><button class="btn small" id="torch">💡 ' + esc(T("light_on")) + '</button></div>'
      + '<div class="card" style="margin-top:12px"><h3>' + esc(T("enter_code_title")) + '</h3><div class="muted small">' + esc(T("enter_code_msg")) + '</div>'
      + '<form class="codein" id="codeform"><input id="code" inputmode="numeric" pattern="[0-9]*" maxlength="14" autocomplete="off" placeholder="' + esc(T("enter_code_hint")) + '">'
      + '<button class="btn prim" type="submit">' + esc(T("check")) + '</button></form></div>'
      + '<p class="muted tiny center">🔒 ' + esc(T("w_scan_privacy")) + '</p>');

    document.getElementById("codeform").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = document.getElementById("code").value.replace(/\D/g, "");
      if (v.length === 8 || v.length === 12 || v.length === 13) go("#produkt/" + v);
      else document.getElementById("code").focus();
    });

    var vid = document.getElementById("vid"), ctext = document.getElementById("ctext");
    scanner = new Scanner(vid, function (code) {
      if (navigator.vibrate) try { navigator.vibrate(60); } catch (e) { /* egal */ }
      go("#produkt/" + code);
    });
    var sc = scanner, hintTimer = setTimeout(function () { if (scanner === sc) ctext.textContent = T("scan_nothing_hint"); }, 12000);
    scanner.start().then(function () {
      if (scanner !== sc) return;
      if (sc.hasTorch()) {
        var row = document.getElementById("torchrow"), btn = document.getElementById("torch"), on = false;
        row.hidden = false;
        btn.addEventListener("click", function () { on = !on; sc.torch(on); btn.textContent = "💡 " + T(on ? "light_off" : "light_on"); });
      }
    }, function (err) {
      clearTimeout(hintTimer);
      var denied = err && (err.name === "NotAllowedError" || err.name === "SecurityError");
      ctext.textContent = T(denied ? "no_cam_permission" : "cam_error").replace(/\n/g, " ");
      document.querySelector(".laser").hidden = true;
    });
  }

  // ------------------------------------------------------------ Produkt (Strichcode)

  function showProduct(code) {
    if (!/^\d{8,14}$/.test(code)) return go("#scan");
    setBar(T("result_title"), true);
    var p = products[code];
    if (p) return renderProduct(p);
    h('<div class="card center"><p>' + esc(T("searching", code)) + '</p></div>');
    Analyzer.lookup(code, Db.lang).then(function (res) {
      if (location.hash !== "#produkt/" + code) return;
      if (res.notFound) return renderProblem(code, false);
      products[code] = res;
      renderProduct(res);
    }, function () {
      if (location.hash !== "#produkt/" + code) return;
      renderProblem(code, true);
    });
  }

  function renderProblem(code, net) {
    h('<div class="card"><h2 style="color:' + (net ? "var(--rot)" : "inherit") + '">' + esc(net ? T("no_connection") : T("not_found", code)) + '</h2>'
      + '<div class="muted small">EAN ' + esc(code) + '</div>'
      + '<p>' + esc(net ? T("net_tip") : T("w_no_ingr")) + '</p>'
      + (net ? '<button class="btn prim" id="retry">' + esc(T("retry")) + '</button>' : '')
      + '<button class="btn" data-go="#liste">📖 ' + esc(T("lookup_head")) + '</button>'
      + (!net ? '<a class="btn" target="_blank" rel="noopener" href="https://world.openfoodfacts.org/cgi/product.pl?type=add&code=' + esc(code) + '">' + esc(T("add_to_off")) + '</a>' : '')
      + '<button class="btn" data-go="#scan">' + esc(T("w_scan_again")) + '</button></div>');
    var r = document.getElementById("retry");
    if (r) r.addEventListener("click", function () { showProduct(code); });
    view.querySelectorAll("[data-go]").forEach(function (b) { b.addEventListener("click", function () { go(b.getAttribute("data-go")); }); });
  }

  function renderProduct(p) {
    var a = animal();
    var r = Analyzer.analyze(p, a);
    var name = p.name || T("no_name");
    var html = animalSwitch() + '<div class="card"><div class="phead">';
    if (p.imageUrl && /^https:\/\//.test(p.imageUrl)) html += '<img src="' + esc(p.imageUrl) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">';
    html += '<div><h2 style="margin:0">' + esc(name) + '</h2>';
    if (p.brand) html += '<div class="muted small">' + esc(p.brand) + '</div>';
    if (p.code) html += '<div class="muted tiny">EAN ' + esc(p.code) + '</div><div class="tiny" style="color:#90A4AE">' + esc(T("code_hint")) + '</div>';
    if (p.code && Analyzer.isInternalCode(p.code)) html += '<div class="warnbox">' + esc(T("internal_code_warning")) + '</div>';
    if (r.petFood) html += '<span class="badge" style="background:var(--akzent)">' + esc(T("pet_food_badge")) + '</span>';
    html += '</div></div></div>';

    var nonFood = false, i;
    for (i = 0; i < r.findings.length; i++) if (r.findings[i].level === r.level && isNonFood(r.findings[i].entry)) nonFood = true;
    var sub = verdictSub(r.level, true, nonFood, a);
    if (r.level === 0 && r.petFood) sub = T("sub_petfood_green");
    if (r.cosmetic) sub = T(r.level === 2 ? "sub_red_other" : "sub_cosmetic");
    html += verdictCard(r.level, sub);

    // Befunde
    html += '<div class="card"><h3>' + esc(T(r.findings.length ? "found" : "result")) + '</h3>';
    if (!r.findings.length) {
      var msg = r.level === -1 ? T("w_no_ingr") : r.petFood ? T("msg_pet_ok", animalPlural(a)) : T("msg_human_ok");
      html += '<p class="pre" style="margin:6px 0 0">' + esc(msg) + '</p>';
    }
    for (i = 0; i < r.findings.length; i++) html += findingRow(r.findings[i], a);
    if (r.findings.length && !r.hasIngredients && !r.petFood) html += '<p class="muted small" style="margin:12px 0 0">' + esc(T("w_name_only")) + '</p>';
    html += '</div>';
    if (r.level >= 1) html += emergencyBox();

    // Bestandteile
    var comps = Analyzer.components(p, a);
    if (comps.length) {
      html += '<div class="card"><h3>' + esc(T("components")) + ' (' + comps.length + ')</h3>';
      if (r.petFood) html += '<div class="muted tiny">' + esc(T("components_hint_pet", animalPlural(a))) + '</div>';
      comps.forEach(function (c) {
        var names = c.entries.map(function (e) { return e.name(); }).join(", ");
        html += '<div class="comp">' + dot(c.level, true) + '<div><div class="' + (c.level >= 1 ? "b" : "") + '">' + esc(c.text) + '</div><div class="tiny" style="color:'
          + (c.entries.length ? "var(--text2)" : "#90A4AE") + '">' + esc(c.entries.length ? "→ " + names : T("not_in_list")) + '</div></div></div>';
      });
      html += '</div>';
    }

    // Zutaten + Quelle
    var srcName = p.source === Analyzer.SRC_OPFF ? "Open Pet Food Facts" : "Open Food Facts";
    var url = (p.source === Analyzer.SRC_OPFF ? "https://world.openpetfoodfacts.org/product/" : "https://world.openfoodfacts.org/product/") + encodeURIComponent(p.code);
    html += '<div class="card"><h3>' + esc(T("ingredients")) + '</h3><p class="muted small pre" style="margin:6px 0 8px;user-select:text">'
      + esc(p.ingredientsDisplay || T("no_ingredients_db")) + '</p><div class="tiny muted">' + esc(T("source", srcName)) + '</div>'
      + '<a class="btn small" target="_blank" rel="noopener" href="' + esc(url) + '">' + esc(T("view_on", srcName)) + '</a></div>'
      + '<button class="btn prim" data-go="#scan">' + esc(T("w_scan_again")) + '</button>'
      + '<p class="foot">' + esc(T("footer")) + '</p>';
    h(html);
    wireAnimal(function () { renderProduct(p); });
    wireEmergency();
    view.querySelectorAll("[data-go]").forEach(function (b) { if (!b.closest(".sos")) b.addEventListener("click", function () { go(b.getAttribute("data-go")); }); });
  }

  function findingRow(f, a) {
    var title, detail, K = Analyzer;
    switch (f.kind) {
      case K.K_DOGFOOD_FOR_CAT: title = T("f_dogfood_title"); detail = T("f_dogfood_text"); break;
      case K.K_CATFOOD_FOR_DOG: title = T("f_catfood_title"); detail = T("f_catfood_text"); break;
      case K.K_SALT: title = T("f_salt_title"); detail = T("f_salt_text", K.fmt(f.value)); break;
      case K.K_FAT: title = T("f_fat_title"); detail = T("f_fat_text", K.fmt(f.value)); break;
      case K.K_COSMETIC: title = T("f_cosmetic_title"); detail = T("f_cosmetic_text"); break;
      case K.K_SUGAR: title = T("f_sugar_title"); detail = T("f_sugar_text", K.fmt(f.value)); break;
      default: title = f.entry.name(); detail = f.entry.infoFor(a);
    }
    return '<div class="find">' + dot(f.level) + '<div class="t"><div style="font-weight:700">' + esc(title) + '</div>'
      + (f.keyword ? '<div class="tiny muted">' + esc(T("recognized_by", f.keyword)) + '</div>' : '')
      + '<div class="small pre" style="margin-top:3px">' + esc(detail) + '</div></div></div>';
  }

  // ------------------------------------------------------------ Notfall-Seite

  function showEmergency() {
    setBar(T("c_title"), true);
    var c = contacts();
    var html = '<div class="sos"><h2>' + esc(T("emergency_title")) + '</h2><p>' + esc(T("emergency_text")) + '</p></div><div class="card">'
      + '<p class="muted small" style="margin:0 0 4px">' + esc(T("c_intro")) + '</p>';
    for (var i = 0; i < 3; i++) {
      var k = c[i];
      html += '<div class="contact"><h3>' + esc(T(C_TITLES[i])) + '</h3>';
      if (k.phone) {
        html += (k.name ? '<div>' + esc(k.name) + '</div>' : '') + '<div class="muted">' + esc(k.phone) + '</div>'
          + (k.note ? '<div class="muted small pre">' + esc(k.note) + '</div>' : '')
          + '<div class="btnrow"><a class="btn red" href="' + esc(telHref(k.phone)) + '">' + esc(T("c_call")) + '</a><button class="btn" data-edit="' + i + '">' + esc(T("edit")) + '</button></div>';
      } else {
        html += '<div class="muted small">' + esc(T("c_empty")) + '</div><button class="btn prim" data-edit="' + i + '">' + esc(T("c_enter")) + '</button>';
      }
      html += '</div>';
    }
    html += '</div><p class="muted small">' + esc(T("c_tip")) + '</p><p class="muted tiny">🔒 ' + esc(T("w_local")) + '</p>';
    h(html);
    view.querySelectorAll("[data-edit]").forEach(function (b) {
      b.addEventListener("click", function () { editContact(parseInt(b.getAttribute("data-edit"), 10)); });
    });
  }

  function editContact(i) {
    var c = contacts(), k = c[i];
    var html = '<h2>' + esc(T(C_TITLES[i])) + '</h2><form id="cf">'
      + '<label class="field"><span>' + esc(T("c_name")) + '</span><input name="name" autocomplete="off" value="' + esc(k.name || "") + '"></label>'
      + '<label class="field"><span>' + esc(T("c_phone")) + '</span><input name="phone" type="tel" inputmode="tel" autocomplete="off" value="' + esc(k.phone || "") + '"></label>'
      + '<label class="field"><span>' + esc(T("c_note")) + '</span><input name="note" autocomplete="off" value="' + esc(k.note || "") + '"></label>'
      + '<button class="btn prim" type="submit">' + esc(T("save")) + '</button>'
      + (k.phone ? '<button class="btn" type="button" data-del>' + esc(T("delete")) + '</button>' : '')
      + '<button class="btn" type="button" data-x>' + esc(T("cancel")) + '</button></form>';
    openDlg(html, function (box) {
      var f = box.querySelector("#cf");
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var phone = f.phone.value.trim();
        c[i] = phone ? { name: f.name.value.trim(), phone: phone, note: f.note.value.trim() } : {};
        save("kontakte", c); closeDlg(); showEmergency();
      });
      var del = box.querySelector("[data-del]");
      if (del) del.addEventListener("click", function () { c[i] = {}; save("kontakte", c); closeDlg(); showEmergency(); });
      box.querySelector("[data-x]").addEventListener("click", closeDlg);
    });
  }

  // ------------------------------------------------------------ Info

  function showInfo() {
    setBar(T("w_info").replace("ℹ️", "").trim(), true);
    var anchor = ANCHORS[Db.lang];
    h('<div class="card"><h2>' + esc(T("app_name")) + '</h2><div class="muted small">Web ' + VERSION + ' · ' + esc(T("w_android")) + ' 6.9</div>'
      + '<p class="small">' + esc(T("w_lite")) + '</p>'
      + '<button class="btn" id="disc">' + esc(T("menu_disclaimer")) + '</button>'
      + '<a class="btn" target="_blank" rel="noopener" href="' + WEB + 'datenschutz/' + anchor + '">' + esc(T("menu_privacy")) + '</a>'
      + '<a class="btn" target="_blank" rel="noopener" href="' + WEB + 'kontakt/' + anchor + '">' + esc(T("menu_contact")) + '</a>'
      + '<a class="btn" target="_blank" rel="noopener" href="' + WEB + 'anleitung.pdf">' + esc(T("menu_manual")) + '</a>'
      + (Db.lang !== Db.DE ? '<p class="muted tiny">' + esc(T("manual_de_only")) + '</p>' : '')
      + '<button class="btn" id="lng">🌐 ' + esc(T("menu_language")) + '</button></div>'
      + '<p class="hint">📲 ' + esc(T("w_install")) + '</p>'
      + '<p class="foot">' + esc(T("footer")) + '</p>');
    document.getElementById("disc").addEventListener("click", function () { showDisclaimer(false); });
    document.getElementById("lng").addEventListener("click", function () { btnLang.click(); });
  }

  // ------------------------------------------------------------ Start der App

  function getJson(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }

  Promise.all([getJson("data/giftliste.json"), getJson("data/giftliste_i18n.json"), getJson("data/texte.json")]).then(function (d) {
    S = d[2];
    Db.lang = load("sprache", detectLang());
    Db.load(d[0], d[1], S.categories);
    route();
    if (!load("hinweis_ok", false)) showDisclaimer(true);
  }, function () {
    view.innerHTML = '<div class="card"><h2>Tier-Giftampel</h2><p>Die Daten konnten nicht geladen werden. Bitte mit Internet erneut öffnen.</p>'
      + '<p>Could not load data. Please open again with internet.</p></div>';
  });

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
})();
