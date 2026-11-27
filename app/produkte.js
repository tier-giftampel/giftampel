/*
 * Tier-Giftampel – Meine Produkte, Produkt manuell eintragen/bearbeiten, Online-Suche.
 * Wie ProductsActivity, EditActivity und SearchActivity der Android-App.
 */
(function () {
  "use strict";
  var GA = window.GA, T = GA.T, esc = GA.esc;

  // ------------------------------------------------------------ Meine Produkte

  GA.routes.produkte = function showProducts() {
    GA.setBar(T("my_products"), true);
    Store.list("produkte").then(function (l) {
      var a = GA.animal();
      l.sort(function (x, y) { return (y.savedAt || 0) - (x.savedAt || 0); });
      var html = GA.animalSwitch() + '<button class="btn prim" data-go="#bearbeiten/neu">' + esc(T("own_product")) + '</button>'
        + '<button class="btn" data-go="#suche">' + esc(T("search_online")) + '</button><div style="height:12px"></div>';
      if (!l.length) html += '<p class="note pre">' + esc(T("products_empty")) + '</p>';
      else {
        html += '<div class="search"><input id="pq" type="search" autocomplete="off" placeholder="' + esc(T("products_search_hint")) + '"></div><div class="list" id="plist">';
        l.forEach(function (raw) {
          var p = GA.normProduct(raw), r = Analyzer.analyze(p, a);
          var thumb = p.photos.length ? '<img class="thumb" data-img="' + esc(p.photos[0]) + '" alt="">' : (p.imageUrl ? '<img class="thumb" src="' + esc(p.imageUrl) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '');
          html += '<div class="row" data-go="#p/' + esc(p.id) + '" data-s="' + esc(((p.name || "") + " " + (p.brand || "") + " " + (p.code || "")).toLowerCase()) + '">'
            + GA.dot(r.level) + thumb + '<div class="t"><div class="n">' + esc(p.name || T("no_name")) + '</div><div class="c">'
            + esc([p.brand, Analyzer.isPlant(p) ? T("plant_badge") : null, p.source === 2 && !Analyzer.isPlant(p) ? T("own_badge") : null].filter(Boolean).join(" · ")) + '</div></div><span class="arr">›</span></div>';
        });
        html += '</div>';
      }
      GA.h(html);
      GA.wireAnimal(showProducts);
      var pq = document.getElementById("pq");
      if (pq) pq.addEventListener("input", function () {
        var q = pq.value.trim().toLowerCase();
        document.querySelectorAll("#plist .row").forEach(function (r) { r.hidden = q && r.getAttribute("data-s").indexOf(q) < 0; });
      });
    });
  };

  // ------------------------------------------------------------ Eintragen / Bearbeiten

  GA.routes.bearbeiten = function (parts, query) {
    var id = parts[1];
    var start = id === "neu" ? Promise.resolve(null) : Store.list("produkte").then(function (l) { return l.filter(function (x) { return x.id === id; })[0] || null; });
    start.then(function (raw) {
      var isNew = !raw;
      var p = raw ? GA.normProduct(raw) : Analyzer.newProduct();
      if (isNew) { p.source = 2; if (query.code) p.code = query.code; }
      var plant = Analyzer.isPlant(p);
      GA.setBar(T(plant ? (isNew ? "plant_edit_title_new" : "plant_edit_title_edit") : (isNew ? "edit_title_new" : "edit_title_edit")), true);
      var photos = (p.photos || []).slice(), added = [], removed = [];
      var petOpts = [["pet_auto", -1], ["pet_none", 0], ["pet_dog", 1], ["pet_cat", 2]];
      var html = (isNew && query.code ? '<p class="note">' + esc(T("edit_from_scan_hint", query.code)) + '</p>' : '')
        + (plant ? '<p class="note pre">' + esc(T("plant_edit_info", p.plantLatin)) + '</p>' : '')
        + '<form id="ef" class="card">'
        + GA.field("name", T("f_name") + " *", p.name)
        + GA.field("brand", T("f_brand"), p.brand)
        + (plant ? '' : GA.field("code", T("f_code"), p.code, 'inputmode="numeric"'))
        + GA.area("ing", T(plant ? "plant_notes" : "f_ingredients"), p.ingredientsDisplay || (p.ingredientTexts[0] || ""), T(plant ? "plant_notes_hint" : "f_ingredients_hint"), 6)
        + (plant ? '' : '<div class="btnrow"><button type="button" class="btn small" id="tidy">' + esc(T("tidy_text")) + '</button><button type="button" class="btn small" id="howto">' + esc(T("scan_text_howto")) + '</button></div>')
        + (plant ? '' : '<label class="field"><span>' + esc(T("pet_label")) + '</span><select name="pet">'
          + petOpts.map(function (o) { return '<option value="' + o[1] + '"' + (p.petOverride === o[1] ? " selected" : "") + '>' + esc(T(o[0])) + '</option>'; }).join("") + '</select></label>')
        + '<div class="field"><span>' + esc(T("photos")) + '</span><div class="strip" id="photos"></div><div class="muted tiny">' + esc(T(plant ? "plant_photos_hint" : "photos_hint")) + '</div>'
        + '<button type="button" class="btn small" id="addph">' + esc(T("take_photo")) + '</button></div>'
        + '<button class="btn prim" type="submit">' + esc(T("save")) + '</button></form>'
        + '<div id="prev"></div>';
      GA.h(html);
      var f = document.getElementById("ef");

      function drawPhotos() {
        var box = document.getElementById("photos");
        box.innerHTML = photos.map(function (pid) { return '<span class="ph"><img data-img="' + esc(pid) + '" alt=""><button type="button" class="phx" data-rm="' + esc(pid) + '">×</button></span>'; }).join("");
        Store.fillImages(box);
        box.querySelectorAll("[data-rm]").forEach(function (b) {
          b.onclick = function () {
            GA.confirm(T("photo_remove_confirm"), T("delete"), true).then(function (ok) {
              if (!ok) return;
              var pid = b.getAttribute("data-rm");
              photos = photos.filter(function (x) { return x !== pid; });
              removed.push(pid);
              drawPhotos();
            });
          };
        });
      }
      drawPhotos();
      document.getElementById("addph").onclick = function () {
        GA.pickPhoto().then(function (blob) {
          if (!blob) return;
          Store.putImg(blob).then(function (pid) { photos.push(pid); added.push(pid); drawPhotos(); });
        });
      };

      function current() {
        var x = GA.normProduct(p);
        x.name = f.name.value.trim();
        x.brand = f.brand.value.trim() || null;
        if (f.code) x.code = f.code.value.replace(/\D/g, "") || null;
        var t = f.ing.value.trim();
        x.ingredientsDisplay = t || null;
        x.ingredientTexts = t ? [t] : [];
        x.ingredientTags = plant ? x.ingredientTags : [];
        if (f.pet) x.petOverride = parseInt(f.pet.value, 10);
        x.photos = photos;
        return x;
      }
      function preview() {
        var box = document.getElementById("prev");
        if (plant) { box.innerHTML = '<p class="muted small">' + esc(T("plant_edit_preview")) + '</p>'; return; }
        var x = current(), a = GA.animal();
        if (!x.ingredientsDisplay) { box.innerHTML = '<div class="card"><h3>' + esc(T("preview")) + '</h3><p class="muted small">' + esc(T("preview_empty")) + '</p></div>'; return; }
        var r = Analyzer.analyze(x, a);
        box.innerHTML = '<div class="card"><h3>' + esc(T("preview")) + '</h3><div class="both" style="margin:6px 0 0">' + GA.dot(r.level) + ' <b>' + esc(GA.levelWord(r.level)) + '</b> · ' + esc(GA.animalName(a)) + '</div></div>'
          + GA.componentsCard(Analyzer.components(x, a), r.petFood, a);
      }
      var t0 = null;
      f.addEventListener("input", function () { clearTimeout(t0); t0 = setTimeout(preview, 250); });
      preview();
      var tidy = document.getElementById("tidy");
      if (tidy) tidy.onclick = function () {
        var raw0 = f.ing.value;
        if (!raw0.trim()) return;
        var looks = Analyzer.looksLikePackagingText(raw0);
        f.ing.value = Analyzer.cleanIngredientText(raw0);
        var pet = Analyzer.detectPetFromText(raw0);
        if (pet > 0 && f.pet && f.pet.value === "-1") f.pet.value = String(pet);
        GA.toast(T(looks ? "pasted_cleaned" : "pasted_check"));
        preview();
      };
      var howto = document.getElementById("howto");
      if (howto) howto.onclick = function () {
        GA.openDlg('<h2>' + esc(T("scan_text_title")) + '</h2><p class="pre small">' + esc(T("scan_text_help")) + '</p><button class="btn" data-x>' + esc(T("close")) + '</button>',
          function (box) { box.querySelector("[data-x]").onclick = GA.closeDlg; });
      };

      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var x = current();
        if (!x.name) { GA.toast(T("name_required")); f.name.focus(); return; }
        if (!isNew && x.source !== 2) x.edited = true;
        removed.forEach(Store.delImg);
        added = [];
        GA.saveProduct(x).then(function (saved) { GA.toast(T("saved_toast")); GA.replace("#p/" + saved.id); });
      });
      GA.cleanup = function () { added.forEach(Store.delImg); };
    });
  };

  // ------------------------------------------------------------ Online suchen

  var last = { q: "", res: null };

  GA.routes.suche = function (parts, query) {
    GA.setBar(T("search_title"), true);
    var link = query.code || null;
    var html = GA.animalSwitch() + (link ? '<p class="note">' + esc(T("search_link_hint", link)) + '</p>' : '<p class="muted small">' + esc(T("search_intro")) + '</p>')
      + '<form class="codein" id="sf"><input id="sq" type="search" enterkeyhint="search" autocomplete="off" placeholder="' + esc(T("search_hint_online")) + '" value="' + esc(last.q) + '">'
      + '<button class="btn prim" type="submit">' + esc(T("search_btn")) + '</button></form><div id="sres" style="margin-top:12px"></div>';
    GA.h(html);
    var box = document.getElementById("sres");
    function show(res) {
      var a = GA.animal();
      if (!res.length) { box.innerHTML = '<p class="note">' + esc(T("search_none")) + '</p>'; return; }
      var out = '<div class="count">' + esc(T("search_count", res.length)) + '</div><div class="list">';
      res.forEach(function (p, i) {
        var r = Analyzer.analyze(p, a);
        out += '<div class="row" data-i="' + i + '">' + GA.dot(r.level)
          + (p.imageUrl ? '<img class="thumb" src="' + esc(p.imageUrl) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '')
          + '<div class="t"><div class="n">' + esc(p.name || T("no_name")) + '</div><div class="c">' + esc([p.brand, p.ingredientTexts.length ? null : T("search_no_ingredients")].filter(Boolean).join(" · ")) + '</div></div><span class="arr">›</span></div>';
      });
      box.innerHTML = out + '</div>';
      box.querySelectorAll(".row").forEach(function (row) {
        row.onclick = function () {
          var p = res[+row.getAttribute("data-i")];
          var step = Promise.resolve(true);
          if (link) step = GA.confirm(T("search_link_confirm", p.name || T("no_name"), link), T("save"));
          step.then(function (ok) {
            if (!ok) return;
            if (link) { p.offCode = p.code; p.code = link; }
            GA.saveProduct(p).then(function (s) { GA.replace("#p/" + s.id); });
          });
        };
      });
    }
    if (last.res && !link) show(last.res);
    GA.wireAnimal(function () { GA.routes.suche(parts, query); });
    document.getElementById("sf").addEventListener("submit", function (e) {
      e.preventDefault();
      var q = document.getElementById("sq").value.trim();
      if (!q) return;
      document.getElementById("sq").blur();
      box.innerHTML = '<p class="muted center">' + esc(T("search_running")) + '</p>';
      Analyzer.search(q, Db.lang).then(function (res) { last = { q: q, res: res }; show(res); },
        function () { box.innerHTML = '<p class="note" style="color:var(--rot)">' + esc(T("search_error")) + '</p>'; });
    });
  };
})();
