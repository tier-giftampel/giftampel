/*
 * Tier-Giftampel – Grundgerüst der Web-App (iPhone-Version).
 * Hier: gemeinsame Bausteine (GA), Startseite, Giftliste, Eintrag, Scannen, Produkte, Notfall, Info.
 * Weitere Bereiche hängen sich über GA.routes ein (rezepte.js, gassi.js, tiere.js, pflanze.js).
 * Alle Daten bleiben im Browser dieses Geräts. Ins Internet geht nur, was der Nutzer selbst auslöst.
 */
(function () {
  "use strict";

  var WEB = "https://tier-giftampel.github.io/giftampel/";
  var VERSION = "2.1";
  var LANG_NAMES = ["Deutsch", "English", "Italiano", "Türkçe", "Ελληνικά"];
  var LANG_SHORT = ["DE", "EN", "IT", "TR", "EL"];
  var ANCHORS = ["#deutsch", "#english", "#italiano", "#turkce", "#ellinika"];
  var COLORS = { "2": "var(--rot)", "1": "var(--gelb)", "0": "var(--gruen)", "-1": "var(--grau)" };
  var RAW = { "2": "#D32F2F", "1": "#F9A825", "0": "#2E7D32", "-1": "#78909C" };

  var S = null;
  var view = document.getElementById("view");
  var barTitle = document.getElementById("barTitle");
  var btnBack = document.getElementById("btnBack");
  var btnLang = document.getElementById("btnLang");
  var dlg = document.getElementById("dlg");
  var listState = { q: "", level: -1, area: -1, shown: 60 };
  var GA = window.GA = { routes: {}, cleanup: null, RAW: RAW, COLORS: COLORS, WEB: WEB };

  // ------------------------------------------------------------ kleine Einstellungen (localStorage)

  function load(k, def) { try { var v = localStorage.getItem("giftampel_" + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } }
  function save(k, v) { try { localStorage.setItem("giftampel_" + k, JSON.stringify(v)); } catch (e) { /* voll */ } }
  GA.load = load; GA.save = save;

  function detectLang() {
    var l = (navigator.language || "de").toLowerCase().slice(0, 2);
    var i = Db.LANG_CODES.indexOf(l);
    return i >= 0 ? i : Db.EN;
  }
  GA.animal = function () { return load("tier", Db.HUND); };
  GA.setAnimal = function (a) { save("tier", a); };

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
  function noIcon(s) { return String(s).replace(/^(?:\p{Extended_Pictographic}|️|‍|[^\p{L}\p{N}])+/u, "").trim(); }
  GA.T = T; GA.esc = esc; GA.noIcon = noIcon;
  GA.levelWord = function (l) { return T(l === 2 ? "v_red" : l === 1 ? "v_yellow" : l === 0 ? "v_green" : "v_unknown"); };
  GA.animalName = function (a) { return T(a === Db.HUND ? "dog" : "cat"); };
  GA.animalPlural = function (a) { return T(a === Db.HUND ? "dogs" : "cats"); };
  GA.dot = function (l, small) {
    return '<i class="dot' + (small ? " s" : "") + (l < 0 && small ? " ring" : "") + '" style="background:' + COLORS[String(l)] + '"></i>';
  };
  GA.locale = function () { return ["de-DE", "en-GB", "it-IT", "tr-TR", "el-GR"][Db.lang]; };
  GA.fmtDate = function (v) {
    if (v == null || v === "") return "";
    var d = typeof v === "number" ? new Date(v) : (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10)) : new Date(v));
    if (isNaN(d)) return String(v);
    return d.toLocaleDateString(GA.locale(), { day: "2-digit", month: "2-digit", year: "numeric" });
  };
  GA.num = function (x) { var s = String(Math.round(x * 10) / 10); return Db.lang === Db.EN ? s : s.replace(".", ","); };

  function h(html) { view.innerHTML = html; window.scrollTo(0, 0); if (window.Store) Store.fillImages(view); }
  GA.h = h;
  GA.view = view;

  GA.setBar = function (title, back) {
    barTitle.textContent = title;
    btnBack.hidden = !back;
    btnLang.textContent = LANG_SHORT[Db.lang];
    document.documentElement.lang = Db.LANG_CODES[Db.lang];
  };

  // ------------------------------------------------------------ Navigation

  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
  GA.go = go;
  GA.replace = function (hash) { history.replaceState(null, "", hash); route(); };
  btnBack.addEventListener("click", function () { if (history.length > 1) history.back(); else go("#start"); });
  window.addEventListener("hashchange", route);
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-go]");
    if (b && !b.closest(".dlg")) { e.preventDefault(); go(b.getAttribute("data-go")); }
  });

  function route() {
    if (GA.cleanup) { try { GA.cleanup(); } catch (e) { /* egal */ } GA.cleanup = null; }
    closeDlg();
    var hsh = location.hash.replace(/^#/, "");
    var q = hsh.indexOf("?"), query = {};
    if (q >= 0) { hsh.slice(q + 1).split("&").forEach(function (kv) { var p = kv.split("="); query[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ""); }); hsh = hsh.slice(0, q); }
    var parts = hsh.split("/").map(function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } });
    var fn = GA.routes[parts[0]] || GA.routes.start;
    fn(parts, query);
  }
  GA.route = route;

  // ------------------------------------------------------------ Dialoge, Rückfragen, Meldungen

  function openDlg(html, onReady) {
    // jedes Mal ein frisches Fenster – sonst blieben Klick-Empfänger früherer Dialoge hängen
    var box = document.createElement("div");
    box.className = "dlgbox";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.innerHTML = html;
    dlg.replaceChild(box, dlg.firstElementChild);
    dlg.hidden = false;
    if (window.Store) Store.fillImages(dlg);
    if (onReady) onReady(box);
  }
  function closeDlg() { dlg.hidden = true; dlg.firstElementChild.innerHTML = ""; }
  GA.openDlg = openDlg; GA.closeDlg = closeDlg;
  dlg.addEventListener("click", function (e) { if (e.target === dlg && load("hinweis_ok", false)) closeDlg(); });

  /** Rückfrage mit zwei Knöpfen; liefert true bei OK. */
  GA.confirm = function (msg, okLabel, danger) {
    return new Promise(function (resolve) {
      openDlg('<p class="pre">' + esc(msg) + '</p><button class="btn ' + (danger ? "red" : "prim") + '" data-ok>' + esc(okLabel || T("ok")) + '</button>'
        + '<button class="btn" data-no>' + esc(T("cancel")) + '</button>', function (box) {
        box.querySelector("[data-ok]").onclick = function () { closeDlg(); resolve(true); };
        box.querySelector("[data-no]").onclick = function () { closeDlg(); resolve(false); };
      });
    });
  };
  /** Auswahl aus einer Liste; liefert den Wert oder null. */
  GA.choose = function (title, options) {
    return new Promise(function (resolve) {
      var html = '<h2>' + esc(title) + '</h2><div class="langlist">';
      options.forEach(function (o, i) { html += '<button data-i="' + i + '" class="' + (o.on ? "on" : "") + '">' + esc(o.label) + '</button>'; });
      html += '</div><button class="btn" data-no>' + esc(T("cancel")) + '</button>';
      openDlg(html, function (box) {
        box.addEventListener("click", function (e) {
          var b = e.target.closest("button");
          if (!b) return;
          closeDlg();
          resolve(b.hasAttribute("data-i") ? options[+b.getAttribute("data-i")].value : null);
        });
      });
    });
  };
  var toastTimer = null;
  GA.toast = function (msg) {
    var t = document.getElementById("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("on"); }, 3200);
  };

  /** Foto wählen oder aufnehmen (das iPhone bietet beides an), verkleinert. Liefert Blob oder null. */
  GA.pickPhoto = function () {
    return new Promise(function (resolve) {
      var inp = document.createElement("input");
      inp.type = "file"; inp.accept = "image/*";
      inp.onchange = function () {
        var f = inp.files && inp.files[0];
        if (!f) return resolve(null);
        Store.shrink(f).then(resolve, function () { GA.toast(T("photo_error")); resolve(null); });
      };
      inp.click();
    });
  };
  /** Großes Foto anzeigen. */
  GA.showPhoto = function (id) {
    openDlg('<img data-img="' + esc(id) + '" alt="" style="width:100%;border-radius:10px"><button class="btn" data-x>' + esc(T("close")) + '</button>', function (box) {
      box.querySelector("[data-x]").onclick = closeDlg;
    });
  };
  /** Teilen über das Teilen-Menü des Geräts (Text oder Datei). */
  GA.share = function (data) {
    if (navigator.share) return navigator.share(data).catch(function () {});
    if (data.text && navigator.clipboard) { navigator.clipboard.writeText(data.text); GA.toast("✓"); }
    return Promise.resolve();
  };

  btnLang.addEventListener("click", function () {
    GA.choose(T("menu_language"), LANG_NAMES.map(function (n, i) { return { label: n, value: i, on: i === Db.lang }; })).then(function (v) {
      if (v == null) return;
      Db.lang = v; save("sprache", v);
      document.dispatchEvent(new Event("sprache"));
      route();
    });
  });

  function showDisclaimer(first) {
    openDlg('<h2>' + esc(T(first ? "disclaimer_first_title" : "menu_disclaimer")) + '</h2>'
      + '<p class="pre small">' + esc(T("disclaimer_text")) + '</p>'
      + '<button class="btn prim" data-ok>' + esc(T(first ? "disclaimer_accept" : "close")) + '</button>', function (box) {
      box.querySelector("[data-ok]").addEventListener("click", function () { save("hinweis_ok", true); closeDlg(); });
    });
  }

  // ------------------------------------------------------------ Hund/Katze

  GA.animalSwitch = function () {
    var a = GA.animal();
    return '<div class="animal" role="group">'
      + '<button data-a="0" class="' + (a === 0 ? "on" : "") + '">🐶 ' + esc(GA.animalName(0)) + '</button>'
      + '<button data-a="1" class="' + (a === 1 ? "on" : "") + '">🐱 ' + esc(GA.animalName(1)) + '</button></div>';
  };
  GA.wireAnimal = function (after) {
    view.querySelectorAll(".animal button[data-a]").forEach(function (b) {
      b.addEventListener("click", function () { GA.setAnimal(parseInt(b.getAttribute("data-a"), 10)); after(); });
    });
  };

  // ------------------------------------------------------------ Ampel und Befunde

  function mix(hex) {
    var c = parseInt(hex.slice(1), 16), r = c >> 16, g = (c >> 8) & 255, b = c & 255, f = 0.78;
    return "rgb(" + Math.round(r * (1 - f) + 0x1E * f) + "," + Math.round(g * (1 - f) + 0x27 * f) + "," + Math.round(b * (1 - f) + 0x2C * f) + ")";
  }
  GA.ampel = function (level) {
    var html = '<div class="ampel" aria-hidden="true">';
    if (level < 0) html += '<i style="background:#3a4449"></i><span class="q">?</span><i style="background:#3a4449"></i>';
    else [2, 1, 0].forEach(function (l) { var on = l === level; html += '<i class="' + (on ? "on" : "") + '" style="background:' + (on ? RAW[String(l)] : mix(RAW[String(l)])) + '"></i>'; });
    return html + '</div>';
  };
  GA.verdictCard = function (level, sub) {
    return '<div class="card verdict">' + GA.ampel(level) + '<div class="big" style="color:' + COLORS[String(level)] + '">' + esc(GA.levelWord(level))
      + '</div><div class="sub">' + esc(sub) + '</div></div>';
  };
  GA.verdictSub = function (level, isProduct, nonFood, a) {
    switch (level) {
      case 2: return T(nonFood ? "sub_red_other" : "sub_red");
      case 1: return T(nonFood ? "sub_yellow_other" : "sub_yellow");
      case 0: return nonFood ? T("sub_green_other") : (isProduct ? T("sub_green_product", GA.animalPlural(a)) : T("sub_green_entry"));
      default: return T("sub_unknown");
    }
  };
  GA.isNonFood = function (e) { return e != null && Db.areaOf(e.category) !== Db.AREA_FOOD; };
  GA.findingRow = function (f, a) {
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
    return '<div class="find">' + GA.dot(f.level) + '<div class="t"><div style="font-weight:700">' + esc(title) + '</div>'
      + (f.keyword ? '<div class="tiny muted">' + esc(T("recognized_by", f.keyword)) + '</div>' : '')
      + '<div class="small pre" style="margin-top:3px">' + esc(detail) + '</div></div></div>';
  };
  GA.componentsCard = function (comps, petFood, a) {
    if (!comps.length) return "";
    var html = '<div class="card"><h3>' + esc(T("components")) + ' (' + comps.length + ')</h3>';
    if (petFood) html += '<div class="muted tiny">' + esc(T("components_hint_pet", GA.animalPlural(a))) + '</div>';
    comps.forEach(function (c) {
      var names = c.entries.map(function (e) { return e.name(); }).join(", ");
      html += '<div class="comp">' + GA.dot(c.level, true) + '<div><div class="' + (c.level >= 1 ? "b" : "") + '">' + esc(c.text) + '</div><div class="tiny" style="color:'
        + (c.entries.length ? "var(--text2)" : "#90A4AE") + '">' + esc(c.entries.length ? "→ " + names : T("not_in_list")) + '</div></div></div>';
    });
    return html + '</div>';
  };

  // ------------------------------------------------------------ Notfall-Kasten

  function contacts() {
    var c = load("kontakte", null);
    if (!Array.isArray(c) || c.length !== 3) c = [{}, {}, {}];
    return c;
  }
  var C_TITLES = ["c_vet", "c_emergency", "c_poison"];
  GA.telHref = function (p) { return "tel:" + String(p).replace(/[^\d+]/g, ""); };
  GA.emergencyBox = function () {
    var c = contacts(), btns = '';
    for (var i = 0; i < 3; i++) if (c[i].phone)
      btns += '<a class="btn red" href="' + esc(GA.telHref(c[i].phone)) + '">📞 ' + esc(T(C_TITLES[i])) + (c[i].name ? " – " + esc(c[i].name) : "") + '</a>';
    if (!btns) btns = '<button class="btn" data-go="#notfall">' + esc(T("c_add_first")) + '</button>';
    return '<div class="sos"><h2>' + esc(T("emergency_title")) + '</h2><p>' + esc(T("emergency_text")) + '</p>' + btns + '</div>';
  };

  // ------------------------------------------------------------ Startseite

  function isStandalone() {
    return window.navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  }
  function tile(go, icon, label, cls) {
    return '<button class="tile' + (cls ? " " + cls : "") + '" data-go="' + go + '"><span class="ic">' + icon + '</span>' + esc(label) + '</button>';
  }

  GA.routes.start = function () {
    GA.setBar(T("app_name"), false);
    Store.list("produkte").then(function (prods) {
      var html = '<div class="hero"><h2>🐶 ' + esc(T("home_title")) + ' 🐱</h2><p>' + esc(T("home_sub")) + '</p></div>'
        + '<div class="tiles">'
        + tile("#scan", "📷", noIcon(T("scan")), "scan")
        + tile("#pflanze", "🌿", noIcon(T("plant_btn")), "plant")
        + tile("#liste", "📖", T("lookup_head"), "wide")
        + tile("#gassi", "🦮", T("hz_walk_head"))
        + tile("#rezepte", "🍲", noIcon(T("rz_btn")))
        + tile("#produkte", "🛒", T("my_products") + (prods.length ? " (" + prods.length + ")" : ""))
        + tile("#bearbeiten/neu", "✏️", noIcon(T("own_product")))
        + tile("#suche", "🔍", noIcon(T("search_online_short")))
        + tile("#tiere", "🐾", noIcon(T("pets_title")))
        + tile("#notfall", "🆘", noIcon(T("menu_emergency")), "sos")
        + tile("#info", "ℹ️", noIcon(T("w_info")))
        + '</div>';
      if (!isStandalone() && /iPhone|iPad|iPod/.test(navigator.userAgent)) html += '<p class="hint">📲 ' + esc(T("w_install")) + '</p>';
      html += '<p class="note">' + esc(T("w_lite")) + '</p><p class="foot">' + esc(T("footer")) + '</p>';
      h(html);
    });
  };

  // ------------------------------------------------------------ Giftliste

  GA.routes.liste = function showList() {
    GA.setBar(T("lookup_head"), true);
    var areas = [["area_all", -1], ["area_food", 0], ["area_plants", 1], ["area_household", 2], ["area_meds", 3]];
    var levels = [["filter_all", -1], ["filter_red", 2], ["filter_yellow", 1], ["filter_green", 0]];
    var html = GA.animalSwitch()
      + '<div class="search"><input id="q" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="' + esc(T("search_hint")) + '" value="' + esc(listState.q) + '">'
      + '<button class="clr" id="clr" aria-label="×">×</button></div><div class="chips">';
    areas.forEach(function (a) { html += '<button class="chip' + (listState.area === a[1] ? " on" : "") + '" data-area="' + a[1] + '">' + esc(T(a[0])) + '</button>'; });
    html += '</div><div class="chips">';
    levels.forEach(function (l) {
      html += '<button class="chip' + (listState.level === l[1] ? " on" : "") + '" data-level="' + l[1] + '">'
        + (l[1] >= 0 ? '<i class="d" style="background:' + COLORS[String(l[1])] + '"></i>' : "") + esc(T(l[0])) + '</button>';
    });
    html += '</div><div class="count" id="count"></div><div id="res"></div><p class="foot">' + esc(T("footer")) + '</p>';
    h(html);
    var q = document.getElementById("q"), timer = null;
    q.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(function () { listState.q = q.value; listState.shown = 60; renderList(); }, 150); });
    q.addEventListener("keydown", function (e) { if (e.key === "Enter") q.blur(); });
    document.getElementById("clr").addEventListener("click", function () { q.value = ""; listState.q = ""; listState.shown = 60; renderList(); q.focus(); });
    view.querySelectorAll("[data-area]").forEach(function (b) { b.addEventListener("click", function () { listState.area = +b.getAttribute("data-area"); listState.shown = 60; showList(); }); });
    view.querySelectorAll("[data-level]").forEach(function (b) { b.addEventListener("click", function () { listState.level = +b.getAttribute("data-level"); listState.shown = 60; showList(); }); });
    GA.wireAnimal(showList);
    renderList();
  };

  function renderList() {
    var a = GA.animal();
    var res = Db.search(listState.q, a, listState.level, listState.area);
    document.getElementById("count").textContent = T("count", res.length, GA.animalPlural(a));
    var html = '', n = Math.min(res.length, listState.shown);
    for (var i = 0; i < n; i++) {
      var e = res[i];
      html += '<div class="row" data-go="#eintrag/' + e.index + '">' + GA.dot(e.level[a]) + '<div class="t"><div class="n">' + esc(e.name()) + '</div><div class="c">'
        + esc(e.categoryName()) + '</div></div><span class="arr">›</span></div>';
    }
    if (res.length > n) html += '<button class="more" id="more">+ ' + (res.length - n) + '</button>';
    var box = document.getElementById("res");
    box.innerHTML = res.length ? '<div class="list">' + html + '</div>' : '';
    var more = document.getElementById("more");
    if (more) more.addEventListener("click", function () { listState.shown += 100; renderList(); });
  }

  GA.routes.eintrag = function showEntry(parts) {
    var idx = parseInt(parts[1], 10), e = Db.entries[idx];
    if (!e) return go("#liste");
    GA.setBar(T("result_title"), true);
    var a = GA.animal(), lvl = e.level[a], both = '';
    for (var k = 0; k < 2; k++) both += '<span>' + GA.dot(e.level[k], true) + esc(T("level_for", GA.animalName(k), GA.levelWord(e.level[k]).toLowerCase())) + '</span>';
    h(GA.animalSwitch()
      + '<div class="card"><h2>' + esc(e.name()) + '</h2><div class="muted small">' + esc(e.categoryName()) + '</div></div>'
      + GA.verdictCard(lvl, GA.verdictSub(lvl, false, GA.isNonFood(e), a))
      + '<div class="card"><h3>' + esc(T("why")) + '</h3><p class="pre" style="margin:6px 0 0">' + esc(e.infoFor(a)) + '</p><div class="both">' + both + '</div></div>'
      + (lvl === 2 ? GA.emergencyBox() : "")
      + '<p class="foot">' + esc(T("footer")) + '</p>');
    GA.wireAnimal(function () { showEntry(parts); });
  };

  // ------------------------------------------------------------ Scannen

  GA.routes.scan = function () {
    GA.setBar(noIcon(T("scan")), true);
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
    var sc = new Scanner(vid, function (code) {
      if (navigator.vibrate) try { navigator.vibrate(60); } catch (e) { /* egal */ }
      go("#produkt/" + code);
    });
    var alive = true;
    GA.cleanup = function () { alive = false; sc.stop(); };
    var hintTimer = setTimeout(function () { if (alive) ctext.textContent = T("scan_nothing_hint"); }, 12000);
    sc.start().then(function () {
      if (!alive) return sc.stop();
      if (sc.hasTorch()) {
        var row = document.getElementById("torchrow"), btn = document.getElementById("torch"), on = false;
        row.hidden = false;
        btn.addEventListener("click", function () { on = !on; sc.torch(on); btn.textContent = "💡 " + T(on ? "light_off" : "light_on"); });
      }
    }, function (err) {
      clearTimeout(hintTimer);
      var denied = err && (err.name === "NotAllowedError" || err.name === "SecurityError");
      ctext.textContent = T(denied ? "no_cam_permission" : "cam_error").replace(/\n/g, " ");
      var l = document.querySelector(".laser"); if (l) l.hidden = true;
    });
  };

  // ------------------------------------------------------------ Produkte (gespeichert, gescannt, gesucht, eigene)

  /** Gespeichertes Produkt in die Form der Prüflogik bringen (NaN statt null usw.). */
  GA.normProduct = function (p) {
    var x = Analyzer.newProduct();
    Object.keys(p).forEach(function (k) { x[k] = p[k]; });
    ["salt", "fat", "sugars"].forEach(function (k) { if (x[k] == null || x[k] === "") x[k] = NaN; });
    ["ingredientTexts", "ingredientTags", "categoryTags", "photos"].forEach(function (k) { if (!Array.isArray(x[k])) x[k] = []; });
    if (x.petOverride == null) x.petOverride = -1;
    return x;
  };
  function storable(p) {
    var o = {};
    Object.keys(p).forEach(function (k) { var v = p[k]; o[k] = typeof v === "number" && isNaN(v) ? null : v; });
    return o;
  }
  GA.saveProduct = function (p) {
    if (!p.id) p.id = Fach.uid();
    p.savedAt = Date.now();
    return Store.upsert("produkte", storable(p)).then(function () { return p; });
  };
  GA.findProductByCode = function (code) {
    return Store.list("produkte").then(function (l) {
      for (var i = 0; i < l.length; i++) if (l[i].code === code || l[i].offCode === code) return l[i];
      return null;
    });
  };

  GA.routes.produkt = function (parts) {
    var code = parts[1] || "";
    if (!/^\d{8,14}$/.test(code)) return go("#scan");
    GA.setBar(T("result_title"), true);
    GA.findProductByCode(code).then(function (saved) {
      if (saved) return GA.replace("#p/" + saved.id);
      h('<div class="card center"><p>' + esc(T("searching", code)) + '</p></div>');
      Analyzer.lookup(code, Db.lang).then(function (res) {
        if (location.hash !== "#produkt/" + code) return;
        if (res.notFound) return renderProblem(code, false);
        GA.saveProduct(res).then(function (p) { GA.replace("#p/" + p.id); });
      }, function () {
        if (location.hash === "#produkt/" + code) renderProblem(code, true);
      });
    });
  };

  function renderProblem(code, net) {
    h('<div class="card"><h2 style="color:' + (net ? "var(--rot)" : "inherit") + '">' + esc(net ? T("no_connection") : T("nf_title")) + '</h2>'
      + '<div class="muted small">EAN ' + esc(code) + '</div>'
      + '<p class="pre">' + esc(net ? T("net_tip") : T("not_found", code)) + '</p>'
      + (net ? '<button class="btn prim" id="retry">' + esc(T("retry")) + '</button>' : '')
      + (!net ? '<button class="btn prim" data-go="#bearbeiten/neu?code=' + esc(code) + '">' + esc(T("create_own")) + '</button>'
        + '<button class="btn" data-go="#suche?code=' + esc(code) + '">' + esc(T("search_online")) + '</button>' : '')
      + '<button class="btn" data-go="#liste">📖 ' + esc(T("lookup_head")) + '</button>'
      + (!net ? '<a class="btn" target="_blank" rel="noopener" href="https://world.openfoodfacts.org/cgi/product.pl?type=add&code=' + esc(code) + '">' + esc(T("add_to_off")) + '</a>' : '')
      + '<button class="btn" data-go="#scan">' + esc(T("w_scan_again")) + '</button></div>');
    var r = document.getElementById("retry");
    if (r) r.addEventListener("click", function () { GA.routes.produkt(["produkt", code]); });
  }

  /** Gespeichertes Produkt anzeigen. */
  GA.routes.p = function (parts) {
    GA.setBar(T("result_title"), true);
    Store.list("produkte").then(function (l) {
      var raw = l.filter(function (x) { return x.id === parts[1]; })[0];
      if (!raw) return go("#produkte");
      renderProduct(GA.normProduct(raw));
    });
  };

  function renderProduct(p, refreshFailed) {
    var a = GA.animal(), r = Analyzer.analyze(p, a), plant = Analyzer.isPlant(p);
    var name = p.name || T("no_name");
    var html = GA.animalSwitch() + '<div class="card"><div class="phead">';
    if (p.photos && p.photos.length) html += '<img data-img="' + esc(p.photos[0]) + '" alt="" data-zoom="' + esc(p.photos[0]) + '">';
    else if (p.imageUrl && /^https:\/\//.test(p.imageUrl)) html += '<img src="' + esc(p.imageUrl) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">';
    html += '<div><h2 style="margin:0">' + esc(name) + '</h2>';
    if (p.brand) html += '<div class="muted small">' + esc(p.brand) + '</div>';
    if (plant) html += '<div class="muted small"><i>' + esc(p.plantLatin) + '</i></div>';
    if (p.code) html += '<div class="muted tiny">EAN ' + esc(p.code) + '</div>';
    if (p.code && p.source !== 2 && !p.edited) html += '<div class="tiny" style="color:#90A4AE">' + esc(T("code_hint")) + '</div>';
    if (p.code && p.source !== 2 && Analyzer.isInternalCode(p.code)) html += '<div class="warnbox">' + esc(T("internal_code_warning")) + '</div>';
    if (p.savedAt) html += '<div class="muted tiny">' + esc(T("saved_on", GA.fmtDate(p.savedAt))) + '</div>';
    if (r.petFood) html += '<span class="badge" style="background:var(--akzent)">' + esc(T("pet_food_badge")) + '</span>';
    if (p.source === 2 && !plant) html += '<span class="badge" style="background:#5C6BC0">' + esc(T("own_badge")) + '</span>';
    if (plant) html += '<span class="badge" style="background:#2E7D32">' + esc(T("plant_badge")) + '</span>';
    html += '</div></div>';
    if (p.photos && p.photos.length > 1) {
      html += '<div class="strip">';
      p.photos.forEach(function (id) { html += '<img data-img="' + esc(id) + '" data-zoom="' + esc(id) + '" alt="">'; });
      html += '</div>';
    }
    html += '<div class="btnrow"><button class="btn small" data-go="#bearbeiten/' + esc(p.id) + '">' + esc(T("edit")) + '</button>'
      + (p.source !== 2 && p.code ? '<button class="btn small" id="refresh">' + esc(T("refresh")) + '</button>' : '')
      + '<button class="btn small" id="del">' + esc(T("delete")) + '</button></div>'
      + (refreshFailed ? '<p class="small" style="color:var(--rot)">' + esc(T("refresh_failed")) + '</p>' : '') + '</div>';

    var nonFood = plant, i;
    for (i = 0; i < r.findings.length; i++) if (r.findings[i].level === r.level && GA.isNonFood(r.findings[i].entry)) nonFood = true;
    var sub = GA.verdictSub(r.level, true, nonFood, a);
    if (r.level === 0 && r.petFood) sub = T("sub_petfood_green");
    if (r.cosmetic) sub = T(r.level === 2 ? "sub_red_other" : "sub_cosmetic");
    if (plant && r.level === -1) sub = T("plant_product_unknown");
    html += GA.verdictCard(r.level, sub);

    html += '<div class="card"><h3>' + esc(T(r.findings.length ? "found" : "result")) + '</h3>';
    if (!r.findings.length) {
      var msg = plant ? T("plant_product_not_in_list", p.plantLatin) : r.level === -1 ? T("w_no_ingr") : r.petFood ? T("msg_pet_ok", GA.animalPlural(a)) : T("msg_human_ok");
      html += '<p class="pre" style="margin:6px 0 0">' + esc(msg) + '</p>';
    }
    for (i = 0; i < r.findings.length; i++) html += GA.findingRow(r.findings[i], a);
    if (plant) html += '<p class="muted small" style="margin:12px 0 0">' + esc(T("plant_product_note", p.plantLatin)) + '</p>';
    else if (r.findings.length && !r.hasIngredients && !r.petFood) html += '<p class="muted small" style="margin:12px 0 0">' + esc(T("msg_name_only")) + '</p>';
    html += '</div>';
    if (r.level >= 1) html += GA.emergencyBox();
    html += GA.componentsCard(Analyzer.components(p, a), r.petFood, a);

    var srcName = p.source === Analyzer.SRC_OPFF ? "Open Pet Food Facts" : "Open Food Facts";
    html += '<div class="card"><h3>' + esc(T(plant ? "plant_notes" : "ingredients")) + '</h3><p class="muted small pre" style="margin:6px 0 8px;user-select:text">'
      + esc(p.ingredientsDisplay || T(plant ? "plant_no_notes" : "no_ingredients_db")) + '</p><div class="tiny muted">'
      + esc(p.source === 2 ? T("source_own_line") : T("source", srcName) + (p.edited ? T("edited_suffix") : "")) + '</div>';
    if (p.source !== 2 && p.code) {
      var url = (p.source === Analyzer.SRC_OPFF ? "https://world.openpetfoodfacts.org/product/" : "https://world.openfoodfacts.org/product/") + encodeURIComponent(p.offCode || p.code);
      html += '<a class="btn small" target="_blank" rel="noopener" href="' + esc(url) + '">' + esc(T("view_on", srcName)) + '</a>';
    }
    html += '</div><button class="btn prim" data-go="#scan">' + esc(T("w_scan_again")) + '</button><p class="foot">' + esc(T("footer")) + '</p>';
    h(html);
    GA.wireAnimal(function () { renderProduct(p); });
    view.querySelectorAll("[data-zoom]").forEach(function (im) { im.addEventListener("click", function () { GA.showPhoto(im.getAttribute("data-zoom")); }); });
    document.getElementById("del").addEventListener("click", function () {
      GA.confirm(T("delete_confirm", name), T("delete"), true).then(function (ok) {
        if (!ok) return;
        Store.remove("produkte", p.id).then(function (gone) {
          (gone && gone.photos || []).forEach(Store.delImg);
          history.back();
        });
      });
    });
    var rf = document.getElementById("refresh");
    if (rf) rf.addEventListener("click", function () {
      rf.disabled = true;
      Analyzer.lookup(p.offCode || p.code, Db.lang).then(function (res) {
        if (res.notFound) return renderProduct(p, true);
        res.id = p.id; res.code = p.code; res.offCode = p.offCode; res.photos = p.photos; res.petOverride = p.petOverride;
        GA.saveProduct(res).then(function () { renderProduct(GA.normProduct(res)); });
      }, function () { renderProduct(p, true); });
    });
  }
  GA.renderProduct = renderProduct;

  // ------------------------------------------------------------ Notfall-Seite

  GA.routes.notfall = function showEmergency() {
    GA.setBar(T("c_title"), true);
    var c = contacts();
    var html = '<div class="sos"><h2>' + esc(T("emergency_title")) + '</h2><p>' + esc(T("emergency_text")) + '</p></div><div class="card">'
      + '<p class="muted small" style="margin:0 0 4px">' + esc(T("c_intro")) + '</p>';
    for (var i = 0; i < 3; i++) {
      var k = c[i];
      html += '<div class="contact"><h3>' + esc(T(C_TITLES[i])) + '</h3>';
      if (k.phone) {
        html += (k.name ? '<div>' + esc(k.name) + '</div>' : '') + '<div class="muted">' + esc(k.phone) + '</div>'
          + (k.address ? '<div class="muted small">' + esc(k.address) + '</div>' : '')
          + (k.note ? '<div class="muted small pre">' + esc(k.note) + '</div>' : '')
          + '<div class="btnrow"><a class="btn red" href="' + esc(GA.telHref(k.phone)) + '">' + esc(T("c_call")) + '</a>'
          + (k.address ? '<a class="btn" target="_blank" rel="noopener" href="https://maps.apple.com/?q=' + encodeURIComponent(k.address) + '">' + esc(T("c_map")) + '</a>' : '')
          + '<button class="btn" data-edit="' + i + '">' + esc(T("edit")) + '</button></div>';
      } else {
        html += '<div class="muted small">' + esc(T("c_empty")) + '</div><button class="btn prim" data-edit="' + i + '">' + esc(T("c_enter")) + '</button>';
      }
      html += '</div>';
    }
    html += '</div><p class="muted small">' + esc(T("c_tip")) + '</p><p class="muted tiny">🔒 ' + esc(T("w_local")) + '</p>';
    h(html);
    view.querySelectorAll("[data-edit]").forEach(function (b) { b.addEventListener("click", function () { editContact(+b.getAttribute("data-edit")); }); });
  };

  function editContact(i) {
    var c = contacts(), k = c[i];
    var html = '<h2>' + esc(T(C_TITLES[i])) + '</h2><form id="cf">'
      + field("name", T("c_name"), k.name) + field("phone", T("c_phone"), k.phone, 'type="tel" inputmode="tel"')
      + field("address", T("c_address"), k.address) + field("note", T("c_note"), k.note)
      + '<button class="btn prim" type="submit">' + esc(T("save")) + '</button>'
      + (k.phone ? '<button class="btn" type="button" data-del>' + esc(T("delete")) + '</button>' : '')
      + '<button class="btn" type="button" data-x>' + esc(T("cancel")) + '</button></form>';
    openDlg(html, function (box) {
      var f = box.querySelector("#cf");
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var phone = f.phone.value.trim();
        c[i] = phone ? { name: f.name.value.trim(), phone: phone, address: f.address.value.trim(), note: f.note.value.trim() } : {};
        save("kontakte", c); closeDlg(); GA.routes.notfall();
      });
      var del = box.querySelector("[data-del]");
      if (del) del.addEventListener("click", function () { c[i] = {}; save("kontakte", c); closeDlg(); GA.routes.notfall(); });
      box.querySelector("[data-x]").addEventListener("click", closeDlg);
    });
  }
  function field(name, label, value, attrs) {
    return '<label class="field"><span>' + esc(label) + '</span><input name="' + name + '" autocomplete="off" ' + (attrs || "") + ' value="' + esc(value || "") + '"></label>';
  }
  GA.field = field;
  GA.area = function (name, label, value, hint, rows) {
    return '<label class="field"><span>' + esc(label) + '</span><textarea name="' + name + '" rows="' + (rows || 4) + '" placeholder="' + esc(hint || "") + '">' + esc(value || "") + '</textarea></label>';
  };

  // ------------------------------------------------------------ Info und Datensicherung

  GA.routes.info = function () {
    GA.setBar(noIcon(T("w_info")), true);
    var anchor = ANCHORS[Db.lang];
    h('<div class="card"><h2>' + esc(T("app_name")) + '</h2><div class="muted small">Web ' + VERSION + ' · ' + esc(T("w_android")) + ' 6.9</div>'
      + '<p class="small">' + esc(T("w_lite")) + '</p>'
      + '<button class="btn" id="disc">' + esc(T("menu_disclaimer")) + '</button>'
      + '<a class="btn" target="_blank" rel="noopener" href="' + WEB + 'datenschutz/' + anchor + '">' + esc(T("menu_privacy")) + '</a>'
      + '<button class="btn" data-go="#impressum">' + esc(T("w_imprint")) + '</button>'
      + '<a class="btn" target="_blank" rel="noopener" href="' + WEB + 'kontakt/' + anchor + '">' + esc(T("menu_contact")) + '</a>'
      + '<a class="btn" target="_blank" rel="noopener" href="' + WEB + 'anleitung.pdf">' + esc(T("menu_manual")) + '</a>'
      + (Db.lang !== Db.DE ? '<p class="muted tiny">' + esc(T("manual_de_only")) + '</p>' : '')
      + '<button class="btn" id="lic">' + esc(T("menu_licenses")) + '</button>'
      + '<button class="btn" id="lng">🌐 ' + esc(T("menu_language")) + '</button></div>'
      + '<div class="card"><h2>' + esc(T("w_backup_title")) + '</h2><p class="small">' + esc(T("w_backup_text")) + '</p>'
      + '<button class="btn prim" id="bsave">' + esc(T("w_backup_save")) + '</button>'
      + '<button class="btn" id="bload">' + esc(T("w_backup_load")) + '</button>'
      + '<p class="muted tiny">🔒 ' + esc(T("w_backup_private")) + '</p></div>'
      + '<p class="hint">📲 ' + esc(T("w_install")) + '</p>'
      + '<p class="foot">' + esc(T("footer")) + '</p>');
    document.getElementById("disc").onclick = function () { showDisclaimer(false); };
    document.getElementById("lng").onclick = function () { btnLang.click(); };
    document.getElementById("lic").onclick = function () {
      openDlg('<h2>' + esc(T("menu_licenses")) + '</h2><p class="pre small">' + esc(T("licenses_text").split("ZXing")[0].trim()) + '</p><p class="pre small">' + esc(T("licenses_plantnet")) + '</p>'
        + '<button class="btn" data-x>' + esc(T("close")) + '</button>', function (box) { box.querySelector("[data-x]").onclick = closeDlg; });
    };
    document.getElementById("bsave").onclick = backupSave;
    document.getElementById("bload").onclick = backupLoad;
  };

  // Impressum (§ 18 Abs. 1 MStV) – steht in der App, damit es auch ohne Internet erreichbar ist
  var IMPRINT = { name: "Luciano Santoro", street: "An der Froschlache 7", city: "67063 Ludwigshafen", mail: "lucianosantoro@kabelmail.de" };
  GA.routes.impressum = function () {
    GA.setBar(T("w_imprint"), true);
    var anchor = ANCHORS[Db.lang];
    h('<div class="card"><h2>' + esc(T("w_imprint")) + '</h2><p class="small">' + esc(T("w_imprint_resp")) + '</p>'
      + '<p>' + esc(IMPRINT.name) + '<br>' + esc(IMPRINT.street) + '<br>' + esc(IMPRINT.city) + '<br>' + esc(T("w_imprint_country")) + '</p>'
      + '<p>' + esc(T("w_imprint_mail")) + ': <a href="mailto:' + esc(IMPRINT.mail) + '">' + esc(IMPRINT.mail) + '</a></p>'
      + '<p class="muted small">' + esc(T("w_imprint_private")) + '</p>'
      + '<button class="btn" id="disc2">' + esc(T("menu_disclaimer")) + '</button>'
      + '<a class="btn" target="_blank" rel="noopener" href="' + WEB + 'datenschutz/' + anchor + '">' + esc(T("menu_privacy")) + '</a></div>');
    document.getElementById("disc2").onclick = function () { showDisclaimer(false); };
  };

  function backupSave() {
    Store.exportAll().then(function (data) {
      var name = "Tier-Giftampel-Sicherung-" + new Date().toISOString().slice(0, 10) + ".json";
      var blob = new Blob([JSON.stringify(data)], { type: "application/json" });
      var file = null;
      try { file = new File([blob], name, { type: "application/json" }); } catch (e) { /* alt */ }
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: name }).catch(function () {});
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
    });
  }
  function backupLoad() {
    var inp = document.createElement("input");
    inp.type = "file"; inp.accept = "application/json,.json";
    inp.onchange = function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      f.text().then(function (txt) {
        var data;
        try { data = JSON.parse(txt); } catch (e) { data = null; }
        if (!data || data.format !== "tier-giftampel-web") return GA.toast(T("w_backup_invalid"));
        GA.confirm(T("w_backup_confirm"), T("tr_import_btn")).then(function (ok) {
          if (!ok) return;
          Store.importAll(data).then(function (c) {
            openDlg('<p>' + esc(T("w_backup_done", c.produkte, c.rezepte, c.tiere, c.gefahren)) + '</p><button class="btn prim" data-x>' + esc(T("ok")) + '</button>', function (box) {
              box.querySelector("[data-x]").onclick = function () { closeDlg(); go("#start"); };
            });
          }, function () { GA.toast(T("tr_error")); });
        });
      });
    };
    inp.click();
  }

  // ------------------------------------------------------------ Start der App

  function getJson(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }

  Promise.all([getJson("data/giftliste.json"), getJson("data/giftliste_i18n.json"), getJson("data/texte.json"), getJson("data/rezepte.json")]).then(function (d) {
    S = d[2];
    GA.texte = S;
    GA.rezepteData = d[3];
    Db.lang = load("sprache", detectLang());
    Db.load(d[0], d[1], S.categories);
    Fach.Health.init(S);
    Store.persist();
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
