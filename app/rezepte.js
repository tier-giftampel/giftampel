/*
 * Tier-Giftampel – Rezepte: 20 mitgelieferte Rezeptideen und eigene Rezepte, jeweils mit der Giftliste geprüft.
 * Eigene Rezepte und Fotos bleiben im Browser. Übernehmen per eingefügtem Text (Erkennung wie in der Android-App).
 */
(function () {
  "use strict";
  var GA = window.GA, T = GA.T, esc = GA.esc, R = Fach.Recipes;

  function all() {
    return Promise.all([Store.list("rezepte"), Store.get("rezeptfotos", {})]).then(function (d) {
      var own = d[0].slice().sort(function (a, b) { return (b.created || 0) - (a.created || 0); });
      var builtin = R.builtin(GA.rezepteData, Db.lang);
      builtin.forEach(function (r) { r.photo = d[1][r.builtinKey] || null; });
      return { own: own, builtin: builtin, photos: d[1] };
    });
  }
  function find(id) {
    return all().then(function (x) { return x.own.concat(x.builtin).filter(function (r) { return r.id === id; })[0] || null; });
  }
  function animalText(r) { return r.animal === R.BOTH ? T("rz_for_both") : GA.animalName(r.animal === R.CAT ? Db.KATZE : Db.HUND); }

  // ------------------------------------------------------------ Liste

  GA.routes.rezepte = function showRecipes() {
    GA.setBar(T("rz_title"), true);
    all().then(function (x) {
      var a = GA.animal();
      var ideas = x.builtin.filter(function (r) { return R.forAnimal(r, a); });
      function row(r) {
        var res = R.check(r, a);
        var pic = r.photo ? '<img class="thumb" data-img="' + esc(r.photo) + '" alt="">' : '<span class="ricon">' + esc(r.icon || "🍽️") + '</span>';
        return '<div class="row" data-go="#rezept/' + esc(r.id) + '">' + pic + '<div class="t"><div class="n">' + esc(r.name) + '</div><div class="c">'
          + esc(T(r.kind === R.MEAL ? "rz_meal" : "rz_snack") + " · " + animalText(r) + (r.time ? " · " + r.time : "")) + '</div></div>' + GA.dot(res.level) + '</div>';
      }
      var html = GA.animalSwitch()
        + '<div class="btnrow"><button class="btn prim" data-go="#rezept-bearbeiten/neu">' + esc(T("rz_add")) + '</button>'
        + '<button class="btn" data-go="#rezept-bearbeiten/neu?text=1">📋 ' + esc(GA.noIcon(T("paste_text"))) + '</button></div>'
        + '<p class="warnnote">' + esc(T("rz_variety_note")) + '</p>';
      if (x.own.length) html += '<h3 class="sect">' + esc(T("rz_mine_n", x.own.length)) + '</h3><div class="list">' + x.own.map(row).join("") + '</div>';
      html += '<h3 class="sect">' + esc(T("rz_ideas_n", ideas.length)) + '</h3><div class="list">' + ideas.map(row).join("") + '</div>'
        + '<p class="muted tiny">🔒 ' + esc(T("rz_local_note")) + '</p>';
      GA.h(html);
      GA.wireAnimal(showRecipes);
    });
  };

  // ------------------------------------------------------------ Rezept ansehen

  function shareText(r) {
    var s = r.name + "\n\n" + T("rz_ingredients") + ":\n" + r.ingredients.map(function (x) { return "• " + x; }).join("\n");
    if (r.steps.length) s += "\n\n" + T("rz_steps") + ":\n" + r.steps.map(function (x, i) { return (i + 1) + ". " + x; }).join("\n");
    if (r.keeps) s += "\n\n" + T("rz_f_keeps") + ": " + r.keeps;
    if (r.note) s += "\n\n" + r.note;
    return s + "\n\n— " + T("rz_share_footer");
  }

  GA.routes.rezept = function showRecipe(parts) {
    find(parts[1]).then(function (r) {
      if (!r) return GA.go("#rezepte");
      GA.setBar(T("rz_title"), true);
      var a = GA.animal(), res = R.check(r, a);
      var sub = res.level === -1 ? T("rz_no_ingredients") : res.level === 0 ? T("rz_green_text") : T("rz_check_findings");
      var html = GA.animalSwitch() + '<div class="card printable">'
        + (r.photo ? '<img class="hero-img" data-img="' + esc(r.photo) + '" alt="">' : '<div class="ricon big">' + esc(r.icon || "🍽️") + '</div>')
        + '<h2>' + esc(r.name) + '</h2><div class="muted small">' + esc(animalText(r) + " · " + T(r.kind === R.MEAL ? "rz_meal" : "rz_snack") + (r.time ? " · " + r.time : "")) + '</div>'
        + (!r.builtinKey ? '<div class="tiny" style="color:#5C6BC0;font-weight:700;margin-top:4px">' + esc(T("rz_own_badge") + (r.source ? " · " + r.source : "")) + '</div>' : '')
        + '<button class="btn small noprint" id="photo">' + esc(T(r.photo ? "rz_photo_replace" : "rz_photo_add")) + '</button></div>'
        + GA.verdictCard(res.level, sub).replace('class="card verdict"', 'class="card verdict printable"');
      if (!R.forAnimal(r, a)) html += '<p class="warnbox">' + esc(T("rz_other_animal")) + '</p>';
      if (res.findings.length) {
        html += '<div class="card printable"><h3>' + esc(T("rz_check_head")) + '</h3>';
        res.findings.forEach(function (f) { html += GA.findingRow(f, a); });
        html += '</div>';
      }
      html += '<div class="card printable"><h3>' + esc(T("rz_ingredients")) + '</h3>'
        + (r.ingredients.length ? '<ul class="ing">' + r.ingredients.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ul>' : '<p class="muted">' + esc(T("rz_none_yet")) + '</p>') + '</div>';
      if (r.steps.length) html += '<div class="card printable"><h3>' + esc(T("rz_steps")) + '</h3><ol class="steps">' + r.steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ol></div>';
      if (r.keeps || r.note) html += '<div class="card printable">' + (r.keeps ? '<p><b>' + esc(T("rz_f_keeps")) + ':</b> ' + esc(r.keeps) + '</p>' : '') + (r.note ? '<p class="pre small">' + esc(r.note) + '</p>' : '') + '</div>';
      html += '<p class="warnnote printable">' + esc(T("rz_variety_note")) + '</p>'
        + '<p class="foot printonly">' + esc(T("rz_pdf_footer")) + '</p>'
        + '<div class="noprint"><button class="btn prim" id="share">' + esc(T("rz_share_text")) + '</button>'
        + '<button class="btn" id="print">' + esc(T("w_print")) + '</button>'
        + (r.builtinKey ? '<button class="btn" data-go="#rezept-bearbeiten/kopie:' + esc(r.builtinKey) + '">' + esc(T("rz_copy_edit")) + '</button>'
          : '<div class="btnrow"><button class="btn" data-go="#rezept-bearbeiten/' + esc(r.id) + '">' + esc(T("edit")) + '</button><button class="btn" id="del">' + esc(T("delete")) + '</button></div>')
        + '</div>';
      GA.h(html);
      GA.wireAnimal(function () { showRecipe(parts); });
      document.getElementById("share").onclick = function () { GA.share({ title: r.name, text: shareText(r) }); };
      document.getElementById("print").onclick = function () { window.print(); };
      document.getElementById("photo").onclick = function () {
        GA.pickPhoto().then(function (blob) {
          if (!blob) return;
          Store.putImg(blob).then(function (pid) {
            var old = r.photo;
            var step = r.builtinKey
              ? Store.get("rezeptfotos", {}).then(function (f) { f[r.builtinKey] = pid; return Store.set("rezeptfotos", f); })
              : Store.upsert("rezepte", Object.assign({}, stripRecipe(r), { photo: pid }));
            step.then(function () { if (old) Store.delImg(old); showRecipe(parts); });
          });
        });
      };
      var del = document.getElementById("del");
      if (del) del.onclick = function () {
        GA.confirm(T("rz_delete_confirm", r.name), T("delete"), true).then(function (ok) {
          if (!ok) return;
          Store.remove("rezepte", r.id).then(function () { if (r.photo) Store.delImg(r.photo); history.back(); });
        });
      };
    });
  };

  function stripRecipe(r) {
    return { id: r.id, animal: r.animal, kind: r.kind, icon: r.icon || "🍽️", name: r.name, time: r.time || null, keeps: r.keeps || null, note: r.note || null,
      ingredients: r.ingredients || [], steps: r.steps || [], photo: r.photo || null, source: r.source || null, created: r.created || Date.now() };
  }

  // ------------------------------------------------------------ Eigenes Rezept anlegen / bearbeiten / übernehmen

  GA.routes["rezept-bearbeiten"] = function (parts, query) {
    var id = parts[1] || "neu";
    var start;
    if (id === "neu") start = Promise.resolve(null);
    else if (id.indexOf("kopie:") === 0) start = find("b:" + id.slice(6)).then(function (b) {
      if (!b) return null;
      var c = stripRecipe(b); c.id = null; c.photo = null; return c;
    });
    else start = find(id);
    start.then(function (r) {
      var isNew = !r || !r.id;
      r = r || { animal: GA.animal() === Db.KATZE ? R.CAT : R.DOG, kind: R.SNACK, icon: "🍽️", ingredients: [], steps: [] };
      GA.setBar(T(isNew ? "rz_new_title" : "rz_edit_title"), true);
      var html = '<div class="card' + (query.text ? '' : ' collapsed') + '" id="imp"><h3>📋 ' + esc(T("rz_import_head")) + '</h3><p class="muted small">' + esc(T("w_paste_recipe_help")) + '</p>'
        + '<textarea id="itext" rows="6"></textarea><button class="btn prim" id="ibtn">' + esc(T("w_recognize")) + '</button></div>'
        + (query.text ? '' : '<button class="btn small" id="showimp">📋 ' + esc(T("rz_import_head")) + '</button>')
        + '<form id="rf" class="card">'
        + GA.field("name", T("rz_f_name"), r.name)
        + '<label class="field"><span>' + esc(T("rz_f_animal")) + '</span><select name="animal">'
        + [[R.DOG, T("dog")], [R.CAT, T("cat")], [R.BOTH, T("rz_for_both")]].map(function (o) { return '<option value="' + o[0] + '"' + (r.animal === o[0] ? " selected" : "") + '>' + esc(o[1]) + '</option>'; }).join("") + '</select></label>'
        + '<label class="field"><span>' + esc(T("rz_f_kind")) + '</span><select name="kind">'
        + [[R.SNACK, T("rz_snack")], [R.MEAL, T("rz_meal")]].map(function (o) { return '<option value="' + o[0] + '"' + (r.kind === o[0] ? " selected" : "") + '>' + esc(o[1]) + '</option>'; }).join("") + '</select></label>'
        + GA.field("time", T("rz_f_time"), r.time)
        + GA.area("ing", T("rz_f_ingredients"), (r.ingredients || []).join("\n"), T("rz_f_ingredients_hint"), 7)
        + GA.area("steps", T("rz_f_steps"), (r.steps || []).join("\n"), T("rz_f_steps_hint"), 7)
        + GA.field("keeps", T("rz_f_keeps"), r.keeps)
        + GA.area("note", T("rz_f_note"), r.note, "", 3)
        + '<button class="btn prim" type="submit">' + esc(T("save")) + '</button></form><div id="rprev"></div>'
        + '<p class="muted tiny">🔒 ' + esc(T("rz_local_note")) + '</p>';
      GA.h(html);
      var f = document.getElementById("rf");
      var showimp = document.getElementById("showimp");
      if (showimp) showimp.onclick = function () { document.getElementById("imp").classList.remove("collapsed"); showimp.remove(); document.getElementById("itext").focus(); };
      function lines(t) { return t.split("\n").map(function (s) { return s.trim(); }).filter(Boolean); }
      function current() {
        var x = stripRecipe(r);
        x.name = f.name.value.trim(); x.animal = f.animal.value; x.kind = f.kind.value;
        x.time = f.time.value.trim() || null; x.ingredients = lines(f.ing.value); x.steps = lines(f.steps.value);
        x.keeps = f.keeps.value.trim() || null; x.note = f.note.value.trim() || null;
        return x;
      }
      function preview() {
        var x = current(), a = GA.animal();
        if (!x.ingredients.length) { document.getElementById("rprev").innerHTML = ""; return; }
        var res = R.check(x, a);
        document.getElementById("rprev").innerHTML = '<div class="card"><h3>' + esc(T("rz_check_head")) + '</h3><div class="both">' + GA.dot(res.level) + ' <b>' + esc(GA.levelWord(res.level)) + '</b> · ' + esc(GA.animalName(a)) + '</div>'
          + res.findings.map(function (fi) { return GA.findingRow(fi, a); }).join("") + '</div>';
      }
      var t0 = null;
      f.addEventListener("input", function () { clearTimeout(t0); t0 = setTimeout(preview, 300); });
      preview();
      document.getElementById("ibtn").onclick = function () {
        var txt = document.getElementById("itext").value;
        if (!txt.trim()) return GA.toast(T("rz_clipboard_empty"));
        var d = R.parseText(txt);
        if (!d.name && !d.ingredients.length && !d.steps.length) return GA.toast(T("rz_text_nothing"));
        if (d.name && !f.name.value.trim()) f.name.value = d.name;
        if (d.ingredients.length) f.ing.value = d.ingredients.join("\n");
        if (d.steps.length) f.steps.value = d.steps.join("\n");
        if (d.keeps && !f.keeps.value.trim()) f.keeps.value = d.keeps;
        if (d.note && !f.note.value.trim()) f.note.value = d.note;
        GA.toast(T(d.found && d.steps.length ? "rz_text_found" : "rz_text_partial"));
        preview();
        f.scrollIntoView({ behavior: "smooth" });
      };
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var x = current();
        if (!x.name) { GA.toast(T("pet_name_required")); f.name.focus(); return; }
        if (!x.id) { x.id = Fach.uid(); x.created = Date.now(); }
        Store.upsert("rezepte", x).then(function () { GA.toast(T("saved_toast")); GA.replace("#rezept/" + x.id); });
      });
    });
  };
})();
