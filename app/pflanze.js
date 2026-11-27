/*
 * Tier-Giftampel – Pflanze erkennen über Pl@ntNet mit dem eigenen Schlüssel des Nutzers.
 * Das Foto wird verkleinert direkt vom Browser an Pl@ntNet gesendet; gespeichert wird es nur,
 * wenn der Nutzer die Pflanze als eigenes Produkt speichert. Fotoerkennung zeigt nie Grün.
 */
(function () {
  "use strict";
  var GA = window.GA, T = GA.T, esc = GA.esc, PC = Fach.PlantCheck;
  var ORGANS = [["leaf", "organ_leaf"], ["flower", "organ_flower"], ["fruit", "organ_fruit"], ["auto", "organ_whole"]];
  var state = { organ: "leaf", blob: null, result: null, chosen: null, remaining: -1, error: null, busy: false };

  function key() { var k = localStorage.getItem("giftampel_plantnet"); return k && k.trim() ? k.trim() : null; }

  GA.routes.pflanze = function show() {
    GA.setBar(T("plant_title"), true);
    if (!key()) return setup();
    var a = GA.animal(), html = GA.animalSwitch() + '<p class="muted small">' + esc(T("plant_intro")) + '</p>'
      + '<div class="card"><h3>' + esc(T("plant_organ_q")) + '</h3><div class="chips wrap">'
      + ORGANS.map(function (o) { return '<button class="chip' + (state.organ === o[0] ? " on" : "") + '" data-o="' + o[0] + '">' + esc(T(o[1])) + '</button>'; }).join("") + '</div>'
      + '<p class="muted tiny">' + esc(T("plant_photo_tip")) + '</p>'
      + '<button class="btn prim" id="shoot">' + esc(T("take_photo")) + '</button></div>';
    if (state.busy) html += '<p class="card center muted">' + esc(T("plant_working")) + '</p>';
    if (state.error) html += '<p class="note" style="color:var(--rot)">' + esc(state.error) + '</p>';
    if (state.result) html += resultHtml(a);
    html += '<p class="warnnote">' + esc(T("plant_disclaimer")) + '</p><div id="myplants"></div>'
      + '<button class="btn small" id="keychg">' + esc(T("plant_key_change")) + '</button>'
      + '<p class="muted tiny">' + esc(T("plant_attribution")) + '</p>';
    GA.h(html);
    GA.wireAnimal(function () { if (state.result) state.result = PC.evaluate(state.result.candidates, GA.animal()); show(); });
    document.querySelectorAll("[data-o]").forEach(function (b) { b.onclick = function () { state.organ = b.getAttribute("data-o"); show(); }; });
    document.getElementById("shoot").onclick = shoot;
    document.getElementById("keychg").onclick = keyDialog;
    document.querySelectorAll("[data-pick]").forEach(function (b) {
      b.onclick = function () { var i = +b.getAttribute("data-pick"); state.chosen = state.chosen === i ? null : i; show(); };
    });
    var undo = document.getElementById("undo");
    if (undo) undo.onclick = function () { state.chosen = null; show(); };
    var sv = document.getElementById("savep");
    if (sv) sv.onclick = saveAsProduct;
    myPlants();
  };

  function resultHtml(a) {
    var r = state.result, html = "";
    var chosen = state.chosen != null ? r.candidates[state.chosen] : null;
    if (chosen) {
      var lvl = PC.chosenLevel(chosen), other = PC.otherWarning(r, chosen);
      html += GA.verdictCard(lvl, chosen.entry ? GA.verdictSub(lvl, false, true, a) : T("plant_chosen_not_in_list"))
        + '<div class="card"><p><b>' + esc(T("plant_chosen", chosen.common || chosen.scientific)) + '</b></p>'
        + (chosen.entry ? '<p class="small pre">' + esc(chosen.entry.infoFor(a)) + '</p>' : '')
        + (other ? '<p class="warnbox">' + esc(T("plant_chosen_other_warn", other.common || other.scientific, r.candidates.indexOf(other) + 1, GA.levelWord(other.level).toLowerCase())) + '</p>' : '')
        + '<button class="btn small" id="undo">' + esc(T("plant_chosen_undo")) + '</button></div>';
      if (lvl >= 1) html += GA.emergencyBox();
    } else {
      var sub;
      if (!r.candidates.length) sub = T("plant_none_found");
      else if (r.warnFor) sub = T(r.level === 2 ? "plant_warn_red" : "plant_warn_yellow", r.warnFor.common || r.warnFor.scientific, r.candidates.indexOf(r.warnFor) + 1, PC.percent(r.warnFor.score));
      else sub = T("plant_unsure");
      html += GA.verdictCard(r.level, sub.replace("%%", "%"));
      if (r.warnFor && r.lowConfidence) html += '<p class="muted small">' + esc(T("plant_low_but_warn")) + '</p>';
      if (r.onlyHarmless) html += '<p class="muted small">' + esc(T("plant_harmless_note")) + '</p>';
      if (r.candidates.length) html += '<p class="note small">' + esc(T("plant_choose_hint")) + '</p>';
      if (r.level >= 1) html += GA.emergencyBox();
    }
    if (r.candidates.length) {
      html += '<div class="card"><h3>' + esc(T("plant_top3")) + '</h3>';
      r.candidates.forEach(function (c, i) {
        var listTxt = c.entry ? (c.level >= 1 ? c.entry.name() + " – " + GA.levelWord(c.level) : T("plant_in_list_harmless", c.entry.name())) : T("plant_not_in_list");
        html += '<div class="find">' + GA.dot(c.entry ? c.level : -1) + '<div class="t"><div style="font-weight:700">' + (i + 1) + '. ' + esc(c.common || c.scientific) + ' · ' + PC.percent(c.score) + ' %</div>'
          + '<div class="tiny muted"><i>' + esc(c.scientific) + '</i>' + (c.family ? " · " + esc(c.family) : "") + '</div><div class="small">' + esc(listTxt) + '</div>'
          + '<button class="btn small' + (state.chosen === i ? " prim" : "") + '" data-pick="' + i + '">' + esc(T(state.chosen === i ? "plant_is_chosen" : "plant_is_mine")) + '</button></div></div>';
      });
      html += '<button class="btn" id="savep">' + esc(T("plant_save_product")) + '</button>';
      if (state.remaining >= 0 && state.remaining < 50) html += '<p class="muted tiny">' + esc(T("plant_quota_low", state.remaining)) + '</p>';
      html += '</div>';
    }
    return html;
  }

  function shoot() {
    GA.pickPhoto().then(function (blob) {
      if (!blob) return;
      return Fach.PlantCheck && blob;
    }).then(function (blob) {
      if (!blob) return;
      state = { organ: state.organ, blob: null, result: null, chosen: null, remaining: -1, error: null, busy: true };
      // für Pl@ntNet noch kleiner: längste Seite 1280 reicht, das Foto ist schon verkleinert
      state.blob = blob;
      GA.routes.pflanze();
      PC.identify(key(), blob, state.organ, Db.LANG_CODES[Db.lang]).then(function (res) {
        state.busy = false;
        if (res.status === "ok") {
          state.result = PC.evaluate(PC.parse(res.json), GA.animal());
          state.remaining = res.json && typeof res.json.remainingIdentificationRequests === "number" ? res.json.remainingIdentificationRequests : -1;
        } else if (res.status === "notfound") {
          state.result = PC.evaluate([], GA.animal());
        } else {
          state.error = T({ offline: "plant_err_offline", key: "plant_err_key", quota: "plant_err_quota" }[res.status] || "plant_err_other");
        }
        if (location.hash === "#pflanze") GA.routes.pflanze();
      });
    });
  }

  function saveAsProduct() {
    var r = state.result;
    var c = state.chosen != null ? r.candidates[state.chosen] : (r.warnFor || r.candidates[0]);
    if (!c) return;
    var step = state.blob ? Store.putImg(state.blob) : Promise.resolve(null);
    step.then(function (pid) {
      var p = Analyzer.newProduct();
      p.source = 2;
      p.name = c.common || c.scientific;
      p.plantLatin = c.scientific;
      p.plantGenus = c.genus;
      p.photos = pid ? [pid] : [];
      return GA.saveProduct(p);
    }).then(function (p) {
      state = { organ: state.organ, blob: null, result: null, chosen: null, remaining: -1, error: null, busy: false };
      GA.go("#bearbeiten/" + p.id);
    });
  }

  function myPlants() {
    Store.list("produkte").then(function (l) {
      var plants = l.filter(function (x) { return x.plantLatin; }), a = GA.animal(), box = document.getElementById("myplants");
      if (!box) return;
      var html = '<h3 class="sect">' + esc(T("plant_my_list", plants.length)) + '</h3>';
      if (!plants.length) html += '<p class="muted small">' + esc(T("plant_my_empty")) + '</p>';
      else html += '<div class="list">' + plants.map(function (raw) {
        var p = GA.normProduct(raw), res = Analyzer.analyze(p, a);
        return '<div class="row" data-go="#p/' + esc(p.id) + '">' + GA.dot(res.level) + (p.photos.length ? '<img class="thumb" data-img="' + esc(p.photos[0]) + '" alt="">' : '')
          + '<div class="t"><div class="n">' + esc(p.name) + '</div><div class="c"><i>' + esc(p.plantLatin) + '</i></div></div><span class="arr">›</span></div>';
      }).join("") + '</div>';
      box.innerHTML = html;
      Store.fillImages(box);
    });
  }

  // ------------------------------------------------------------ Schlüssel einrichten

  function setup() {
    GA.h('<div class="card"><h2>🌿 ' + esc(T("plant_title")) + '</h2><p class="pre small">' + esc(T("plant_setup_text")) + '</p>'
      + '<button class="btn prim" id="keyset">' + esc(T("plant_setup_btn")) + '</button></div>'
      + '<p class="warnnote">' + esc(T("plant_disclaimer")) + '</p><p class="muted tiny">' + esc(T("plant_attribution")) + '</p>');
    document.getElementById("keyset").onclick = keyDialog;
  }

  function keyDialog() {
    var cur = key();
    GA.openDlg('<h2>' + esc(T("plant_key_change")) + '</h2><p class="pre small">' + esc(T("plant_key_help")) + '</p>'
      + '<a class="btn" target="_blank" rel="noopener" href="https://my.plantnet.org/">' + esc(T("plant_key_site")) + '</a>'
      + '<label class="field"><span>' + esc(T("plant_key_hint")) + '</span><input id="kin" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(cur || "") + '"></label>'
      + '<button class="btn prim" id="kok">' + esc(T("save")) + '</button>'
      + (cur ? '<button class="btn" id="krm">' + esc(T("plant_key_remove")) + '</button>' : '')
      + '<button class="btn" data-x>' + esc(T("cancel")) + '</button>', function (box) {
      box.querySelector("[data-x]").onclick = GA.closeDlg;
      box.querySelector("#kok").onclick = function () {
        var k = box.querySelector("#kin").value.trim();
        if (!/^[A-Za-z0-9_\-]{10,64}$/.test(k)) { GA.toast(T("plant_key_invalid")); return; }
        localStorage.setItem("giftampel_plantnet", k);
        GA.closeDlg(); GA.routes.pflanze();
      };
      var rm = box.querySelector("#krm");
      if (rm) rm.onclick = function () { localStorage.removeItem("giftampel_plantnet"); GA.closeDlg(); GA.routes.pflanze(); };
    });
  }
})();
