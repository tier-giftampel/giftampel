/*
 * Tier-Giftampel – Meine Tiere: Karteikarte, Impfungen, Gewicht mit Rassen-Spanne, Körperzustand,
 * Medikamente (ohne Benachrichtigung, Gaben zum Abhaken) und Suchplakat zum Drucken. Alles nur im Browser.
 */
(function () {
  "use strict";
  var GA = window.GA, T = GA.T, esc = GA.esc, Hh = Fach.Health;

  function pets() { return Store.list("tiere").then(function (l) { return l.sort(function (a, b) { return (a.name || "").localeCompare(b.name || ""); }); }); }
  function getPet(id) { return Store.list("tiere").then(function (l) { return l.filter(function (x) { return x.id === id; })[0] || null; }); }
  function savePet(p) { p.savedAt = Date.now(); return Store.upsert("tiere", p); }
  function ageText(iso) {
    var a = Hh.age(iso);
    if (!a) return "";
    var y = a[0] === 1 ? T("age_year1") : T("age_years", a[0]);
    if (a[0] >= 2) return y;
    var m = a[1] === 1 ? T("age_month1") : T("age_months", a[1]);
    return a[0] === 0 ? m : y + ", " + m;
  }
  function sexText(p) {
    if (p.sex === "m") return T(p.animal === Db.HUND ? "sex_m_dog" : "sex_m_cat");
    if (p.sex === "f") return T(p.animal === Db.HUND ? "sex_f_dog" : "sex_f_cat");
    return null;
  }
  function kg(x) { return GA.num(x); }

  /** Anstehendes: Impfungen in höchstens 7 Tagen fällig oder überfällig, Geburtstage in höchstens 7 Tagen. */
  function reminders(list) {
    var out = [];
    list.forEach(function (p) {
      var bd = Hh.daysUntilBirthday(p.birthday);
      if (bd <= 7) out.push({ days: bd, text: bd === 0 ? T("rem_bday_today", p.name) : bd === 1 ? T("rem_bday_tomorrow", p.name) : T("rem_bday_days", p.name, bd), id: p.id });
      Hh.latestVaccs(p.vaccs || []).forEach(function (v) {
        var d = Hh.daysUntil(v.due);
        if (d > 7) return;
        var n = Hh.vaccName(v, p.animal);
        out.push({ days: d, id: p.id, text: d < 0 ? T("rem_vacc_overdue", p.name, n, -d, GA.fmtDate(v.due)) : d === 0 ? T("rem_vacc_today", p.name, n) : T("rem_vacc_days", p.name, n, d, GA.fmtDate(v.due)) });
      });
    });
    return out.sort(function (a, b) { return a.days - b.days; });
  }

  // ------------------------------------------------------------ Liste

  GA.routes.tiere = function () {
    GA.setBar(GA.noIcon(T("pets_title")), true);
    pets().then(function (list) {
      var html = '<button class="btn prim" data-go="#tier-bearbeiten/neu">' + esc(T("pets_add")) + '</button>';
      var rem = reminders(list);
      if (rem.length) html += '<div class="card" style="margin-top:12px"><h3>' + esc(T("rem_title")) + '</h3>' + rem.map(function (r) { return '<p class="small rowlink" data-go="#tier/' + esc(r.id) + '">' + esc(r.text) + '</p>'; }).join("") + '</div>';
      if (!list.length) html += '<p class="note pre">' + esc(T("pets_empty")) + '</p>';
      else html += '<div class="list" style="margin-top:12px">' + list.map(function (p) {
        var b = Hh.breed(p.animal, p.breed);
        return '<div class="row" data-go="#tier/' + esc(p.id) + '">' + (p.photo ? '<img class="thumb round" data-img="' + esc(p.photo) + '" alt="">' : '<span class="ricon">' + (p.animal === Db.HUND ? "🐶" : "🐱") + '</span>')
          + '<div class="t"><div class="n">' + esc(p.name) + '</div><div class="c">' + esc([b ? Hh.breedName(b) : GA.animalName(p.animal), ageText(p.birthday), p.chip ? T("pets_chip_short", p.chip) : null].filter(Boolean).join(" · ")) + '</div></div><span class="arr">›</span></div>';
      }).join("") + '</div>';
      html += '<p class="muted tiny">' + esc(T("pets_local_hint")) + '</p>';
      GA.h(html);
    });
  };

  // ------------------------------------------------------------ Karteikarte bearbeiten

  GA.routes["tier-bearbeiten"] = function (parts) {
    var id = parts[1];
    (id === "neu" ? Promise.resolve(null) : getPet(id)).then(function (orig) {
      var isNew = !orig;
      var p = orig ? JSON.parse(JSON.stringify(orig)) : { id: Fach.uid(), animal: GA.animal(), vaccs: [], weights: [], meds: [], doses: [], bcs: 0 };
      var photoNew = null;
      GA.setBar(T(isNew ? "pet_new" : "pet_edit"), true);
      function breedOptions(animal, sel) {
        var l = Hh.breeds(animal).slice().sort(function (a, b) { if (a.mixed !== b.mixed) return a.mixed ? -1 : 1; return Hh.breedName(a).localeCompare(Hh.breedName(b)); });
        return '<option value="">' + esc(T("breed_none")) + '</option>' + l.map(function (b) { return '<option value="' + b.key + '"' + (b.key === sel ? " selected" : "") + '>' + esc(Hh.breedName(b)) + '</option>'; }).join("");
      }
      function sexOptions(animal, sel) {
        return [["", T("sex_unknown")], ["m", T(animal === Db.HUND ? "sex_m_dog" : "sex_m_cat")], ["f", T(animal === Db.HUND ? "sex_f_dog" : "sex_f_cat")]]
          .map(function (o) { return '<option value="' + o[0] + '"' + ((sel || "") === o[0] ? " selected" : "") + '>' + esc(o[1]) + '</option>'; }).join("");
      }
      var html = '<form id="tf" class="card">'
        + '<div class="field"><span>' + esc(T("pet_kind")) + '</span><div class="animal" id="kind"><button type="button" data-k="0" class="' + (p.animal === 0 ? "on" : "") + '">🐶 ' + esc(T("dog")) + '</button><button type="button" data-k="1" class="' + (p.animal === 1 ? "on" : "") + '">🐱 ' + esc(T("cat")) + '</button></div></div>'
        + GA.field("name", T("pet_name") + " *", p.name)
        + GA.field("birthday", T("pet_birthday"), p.birthday, 'type="date"')
        + '<label class="field"><span>' + esc(T("pet_breed_pick")) + '</span><select name="breed">' + breedOptions(p.animal, p.breed) + '</select></label>'
        + '<label class="field"><span>' + esc(T("pet_sex")) + '</span><select name="sex">' + sexOptions(p.animal, p.sex) + '</select></label>'
        + GA.field("chip", T("pet_chip"), p.chip, 'inputmode="numeric"') + '<div class="muted tiny">' + esc(T("pet_chip_hint")) + '</div>'
        + GA.area("looks", T("pet_looks"), p.looks, T("pet_looks_hint"), 2) + '<div class="muted tiny">' + esc(T("pet_looks_note")) + '</div>'
        + GA.area("notes", T("pet_notes"), p.notes, T("pet_notes_hint"), 3)
        + '<div class="field"><span>' + esc(T("photos")) + '</span><div id="pph">' + (p.photo ? '<img class="hero-img" data-img="' + esc(p.photo) + '" alt="">' : '') + '</div>'
        + '<button type="button" class="btn small" id="ph">' + esc(T("take_photo")) + '</button></div>'
        + '<button class="btn prim" type="submit">' + esc(T("save")) + '</button></form><p class="muted tiny">' + esc(T("pets_local_hint")) + '</p>';
      GA.h(html);
      var f = document.getElementById("tf");
      document.querySelectorAll("#kind button").forEach(function (b) {
        b.onclick = function () {
          p.animal = +b.getAttribute("data-k");
          document.querySelectorAll("#kind button").forEach(function (x) { x.classList.toggle("on", x === b); });
          f.breed.innerHTML = breedOptions(p.animal, null);
          f.sex.innerHTML = sexOptions(p.animal, f.sex.value);
        };
      });
      document.getElementById("ph").onclick = function () {
        GA.pickPhoto().then(function (blob) {
          if (!blob) return;
          Store.putImg(blob).then(function (pid) {
            if (photoNew) Store.delImg(photoNew);
            photoNew = pid;
            document.getElementById("pph").innerHTML = '<img class="hero-img" data-img="' + esc(pid) + '" alt="">';
            Store.fillImages(document.getElementById("pph"));
          });
        });
      };
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        p.name = f.name.value.trim();
        if (!p.name) { GA.toast(T("pet_name_required")); f.name.focus(); return; }
        p.birthday = f.birthday.value || null;
        p.breed = f.breed.value || null;
        p.sex = f.sex.value || null;
        p.chip = f.chip.value.replace(/\s/g, "") || null;
        p.looks = f.looks.value.trim() || null;
        p.notes = f.notes.value.trim() || null;
        var old = p.photo;
        if (photoNew) { p.photo = photoNew; photoNew = null; }
        if (p.chip && !/^\d{15}$/.test(p.chip)) GA.toast(T("pet_chip_warn"));
        savePet(p).then(function () { if (old && old !== p.photo) Store.delImg(old); GA.replace("#tier/" + p.id); });
      });
      GA.cleanup = function () { if (photoNew) Store.delImg(photoNew); };
    });
  };

  // ------------------------------------------------------------ Karteikarte ansehen

  GA.routes.tier = function showPet(parts) {
    getPet(parts[1]).then(function (p) {
      if (!p) return GA.go("#tiere");
      p.vaccs = p.vaccs || []; p.weights = p.weights || []; p.meds = p.meds || []; p.doses = p.doses || [];
      GA.setBar(p.name, true);
      var b = Hh.breed(p.animal, p.breed), today = Hh.today();
      var html = '<div class="card center">' + (p.photo ? '<img class="pet-img" data-img="' + esc(p.photo) + '" alt="">' : '<div class="ricon big">' + (p.animal === Db.HUND ? "🐶" : "🐱") + '</div>')
        + '<h2 style="margin:8px 0 2px">' + esc(p.name) + '</h2><div class="muted small">' + esc([b ? Hh.breedName(b) : GA.animalName(p.animal), sexText(p), ageText(p.birthday)].filter(Boolean).join(" · ")) + '</div>'
        + (p.birthday ? '<div class="muted small">🎂 ' + esc(GA.fmtDate(p.birthday)) + '</div>' : '')
        + (p.chip ? '<div class="muted small">' + esc(T("pets_chip_short", p.chip)) + '</div>' : '')
        + '<div class="btnrow"><button class="btn small" data-go="#tier-bearbeiten/' + esc(p.id) + '">' + esc(T("edit")) + '</button><button class="btn small" id="pdel">' + esc(T("delete")) + '</button></div></div>'
        + '<button class="btn" data-go="#plakat/' + esc(p.id) + '">' + esc(T("poster_btn_top")) + '</button><div style="height:12px"></div>';
      if (p.looks || p.notes) html += '<div class="card">' + (p.looks ? '<p class="small"><b>' + esc(GA.noIcon(T("pet_looks").replace(/\s*\(.*\)$/, ""))) + ':</b> ' + esc(p.looks) + '</p>' : '') + (p.notes ? '<p class="small pre">' + esc(p.notes) + '</p>' : '') + '</div>';

      // Impfungen
      var latest = Hh.latestVaccs(p.vaccs).slice().sort(function (a, c) { return (a.due || "9") < (c.due || "9") ? -1 : 1; });
      html += '<div class="card"><h3>' + esc(T("vacc_title")) + '</h3><p class="muted tiny">' + esc(T("vacc_hint")) + '</p>';
      if (!latest.length) html += '<p class="muted small">' + esc(T("vacc_none")) + '</p>';
      latest.forEach(function (v) {
        var d = Hh.daysUntil(v.due), st = "", col = "var(--text2)";
        if (v.due) {
          if (d < 0) { st = T("vacc_overdue", -d); col = "var(--rot)"; }
          else if (d === 0) { st = T("vacc_due_today"); col = "var(--rot)"; }
          else if (d <= 30) { st = T("vacc_due_in", d); col = "#8D5A00"; }
        }
        html += '<div class="vrow" data-v="' + p.vaccs.indexOf(v) + '"><div class="n">' + esc(Hh.vaccName(v, p.animal)) + '</div><div class="small muted">' + esc(T("vacc_given", GA.fmtDate(v.date)) + (v.due ? " · " + T("vacc_next", GA.fmtDate(v.due)) : "")) + '</div>'
          + (st ? '<div class="small" style="color:' + col + ';font-weight:600">' + esc(st) + '</div>' : '') + (v.note ? '<div class="tiny muted">' + esc(v.note) + '</div>' : '') + '</div>';
      });
      var older = p.vaccs.filter(function (v) { return latest.indexOf(v) < 0; });
      if (older.length) html += '<details><summary class="small muted">' + esc(T("vacc_older")) + ' (' + older.length + ')</summary>' + older.map(function (v) {
        return '<div class="vrow" data-v="' + p.vaccs.indexOf(v) + '"><div class="small">' + esc(Hh.vaccName(v, p.animal)) + ' · ' + esc(GA.fmtDate(v.date)) + '</div></div>';
      }).join("") + '</details>';
      html += '<button class="btn small" id="vadd">' + esc(T("vacc_add")) + '</button></div>';

      // Gewicht
      var st = Hh.weightStatus(p), ws = p.weights.slice().sort(function (a, c) { return a.date < c.date ? -1 : 1; });
      html += '<div class="card"><h3>' + esc(T("w_title")) + '</h3>';
      if (ws.length) html += weightChart(ws, st.range);
      var wtext = "";
      if (!st.range) wtext = T("w_no_breed");
      else if (st.kind === "none") wtext = T("w_range_only", kg(st.range[0]), kg(st.range[1]));
      else if (st.kind === "growing") wtext = T("w_growing", kg(st.range[0]), kg(st.range[1]));
      else if (st.kind === "ok") wtext = T("w_ok", kg(st.range[0]), kg(st.range[1]));
      else if (st.kind === "under") wtext = T("w_under", kg(st.diff), kg(st.range[0]), kg(st.range[1]));
      else if (st.kind === "over") wtext = T("w_over", kg(st.diff), kg(st.range[0]), kg(st.range[1]));
      html += '<p class="small">' + esc(wtext) + '</p>';
      if (st.breed && st.breed.mixed) html += '<p class="muted tiny">' + esc(T("w_mixed_note")) + '</p>';
      if (st.breed && p.animal === Db.KATZE && !p.sex) html += '<p class="muted tiny">' + esc(T("w_sex_note")) + '</p>';
      if (ws.length) html += '<div class="wlist">' + ws.slice().reverse().slice(0, 8).map(function (w) { return '<span class="chip" data-w="' + esc(w.date) + '">' + esc(GA.fmtDate(w.date)) + ': ' + esc(kg(w.kg)) + ' kg</span>'; }).join("") + '</div>';
      html += '<button class="btn small" id="wadd">' + esc(T("w_add")) + '</button>';
      html += '<div class="bcs"><b>' + esc(T("bcs_label")) + ':</b> ' + esc(p.bcs ? T("bcs_value", p.bcs, T(Hh.bcsGroup(p.bcs))) : T("bcs_none")) + (p.bcsDate ? ' <span class="muted tiny">(' + esc(GA.fmtDate(p.bcsDate)) + ')</span>' : '')
        + '<div class="btnrow"><button class="btn small" id="bcs">' + esc(T("bcs_title")) + '</button><button class="btn small" id="bcshelp">' + esc(T("bcs_help_btn")) + '</button></div></div></div>';

      // Medikamente
      html += '<div class="card"><h3>' + esc(T("med_title")) + '</h3><p class="warnbox pre small">' + esc(T("med_warning").split("\n").slice(0, 3).join("\n")) + '</p><p class="muted tiny">' + esc(T("w_med_no_remind")) + '</p>';
      if (!p.meds.length) html += '<p class="muted small">' + esc(T("med_none")) + '</p>';
      p.meds.forEach(function (m) {
        var active = Hh.medActiveOn(m, today);
        html += '<div class="vrow"><div class="n" data-med="' + esc(m.id) + '">' + esc(m.name) + (m.amount || m.unit ? ' · ' + esc(((m.amount || "") + " " + (m.unit ? T(m.unit) : "")).trim()) : '') + ' ›</div>'
          + '<div class="small muted">' + esc((m.times && m.times.length ? T("med_times_line", m.times.join(", ")) : T("med_no_times")) + (m.end ? " · " + T("med_until", GA.fmtDate(m.end)) : "")) + '</div>'
          + (m.note ? '<div class="tiny muted">' + esc(m.note) + '</div>' : '');
        if (active && m.times && m.times.length) {
          html += '<div class="doses">' + m.times.map(function (t) {
            var given = p.doses.filter(function (d) { return d.medId === m.id && d.date === today && d.time === t; })[0];
            return '<button class="dose' + (given ? " on" : "") + '" data-dose="' + esc(m.id) + '|' + t + '">' + (given ? "✓ " : "") + esc(t) + '</button>';
          }).join("") + '</div><div class="tiny muted">' + esc(T("med_tap_hint")) + '</div>';
        }
        html += '</div>';
      });
      html += '<button class="btn small" id="madd">' + esc(T("med_add")) + '</button></div><p class="muted tiny">' + esc(T("pets_local_hint")) + '</p>';
      GA.h(html);

      var again = function () { savePet(p).then(function () { showPet(parts); }); };
      document.getElementById("pdel").onclick = function () {
        GA.confirm(T("delete_confirm_pet", p.name), T("delete"), true).then(function (ok) {
          if (!ok) return;
          Store.remove("tiere", p.id).then(function () { if (p.photo) Store.delImg(p.photo); GA.go("#tiere"); });
        });
      };
      document.getElementById("vadd").onclick = function () { editVacc(p, null, again); };
      document.querySelectorAll("[data-v]").forEach(function (el) { el.onclick = function () { editVacc(p, p.vaccs[+el.getAttribute("data-v")], again); }; });
      document.getElementById("wadd").onclick = function () { editWeight(p, null, again); };
      document.querySelectorAll("[data-w]").forEach(function (el) { el.onclick = function () { editWeight(p, p.weights.filter(function (w) { return w.date === el.getAttribute("data-w"); })[0], again); }; });
      document.getElementById("bcs").onclick = function () {
        GA.choose(T("bcs_title"), [{ label: T("bcs_none"), value: 0, on: !p.bcs }].concat([1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return { label: n + " – " + T("bcs_" + n), value: n, on: p.bcs === n }; })))
          .then(function (v) { if (v == null) return; p.bcs = v; p.bcsDate = v ? Hh.today() : null; again(); });
      };
      document.getElementById("bcshelp").onclick = function () {
        GA.openDlg('<h2>' + esc(T("bcs_title")) + '</h2><p class="pre small">' + esc(T("bcs_help")) + '</p><button class="btn" data-x>' + esc(T("close")) + '</button>', function (box) { box.querySelector("[data-x]").onclick = GA.closeDlg; });
      };
      document.getElementById("madd").onclick = function () { editMed(p, null, again); };
      document.querySelectorAll("[data-med]").forEach(function (el) { el.onclick = function () { editMed(p, p.meds.filter(function (m) { return m.id === el.getAttribute("data-med"); })[0], again); }; });
      document.querySelectorAll("[data-dose]").forEach(function (el) {
        el.onclick = function () {
          var x = el.getAttribute("data-dose").split("|"), m = p.meds.filter(function (q) { return q.id === x[0]; })[0], t = x[1];
          var given = p.doses.filter(function (d) { return d.medId === m.id && d.date === today && d.time === t; })[0];
          if (given) {
            var at = new Date(given.at).toLocaleTimeString(GA.locale(), { hour: "2-digit", minute: "2-digit" });
            GA.confirm(T("med_confirm_undo", m.name, t, at), T("med_undo_btn")).then(function (ok) { if (ok) { p.doses = p.doses.filter(function (d) { return d !== given; }); again(); } });
          } else {
            GA.confirm(T("med_confirm_given", m.name, t), T("med_given_btn")).then(function (ok) {
              if (!ok) return;
              p.doses.push({ medId: m.id, date: today, time: t, at: Date.now() });
              Hh.pruneDoses(p);
              again();
            });
          }
        };
      });
    });
  };

  function weightChart(ws, range) {
    var W = 320, H = 120, pad = 26;
    var vals = ws.map(function (w) { return w.kg; });
    var lo = Math.min.apply(null, vals.concat(range ? [range[0]] : [])), hi = Math.max.apply(null, vals.concat(range ? [range[1]] : []));
    if (hi - lo < 1) { hi += 0.5; lo -= 0.5; }
    var span = hi - lo; lo -= span * 0.1; hi += span * 0.1;
    var t0 = Hh.parse(ws[0].date).getTime(), t1 = Hh.parse(ws[ws.length - 1].date).getTime();
    function x(i) { return ws.length === 1 ? W / 2 : pad + (Hh.parse(ws[i].date).getTime() - t0) / Math.max(1, t1 - t0) * (W - pad - 10); }
    function y(v) { return 8 + (hi - v) / (hi - lo) * (H - 24); }
    var svg = '<svg class="wchart" viewBox="0 0 ' + W + ' ' + H + '" role="img">';
    if (range) svg += '<rect x="' + pad + '" y="' + y(range[1]).toFixed(1) + '" width="' + (W - pad - 4) + '" height="' + Math.max(1, y(range[0]) - y(range[1])).toFixed(1) + '" fill="#E8F5E9"/>';
    svg += '<text x="2" y="' + (y(hi - (hi - lo) * 0.1) + 4).toFixed(0) + '" class="ax">' + GA.num(hi - (hi - lo) * 0.1) + '</text><text x="2" y="' + (y(lo + (hi - lo) * 0.1) + 4).toFixed(0) + '" class="ax">' + GA.num(lo + (hi - lo) * 0.1) + '</text>';
    svg += '<polyline fill="none" stroke="#00897B" stroke-width="2.5" points="' + ws.map(function (w, i) { return x(i).toFixed(1) + "," + y(w.kg).toFixed(1); }).join(" ") + '"/>';
    ws.forEach(function (w, i) { svg += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(w.kg).toFixed(1) + '" r="3.5" fill="#00897B"/>'; });
    return svg + '</svg>';
  }

  // ------------------------------------------------------------ Dialoge: Impfung, Gewicht, Medikament

  function editVacc(p, v, done) {
    var isNew = !v;
    v = v ? JSON.parse(JSON.stringify(v)) : { type: null, customName: null, date: Hh.today(), due: null, note: null };
    function pickType() {
      return GA.choose(T("vacc_choose"), Hh.vaccTypes(p.animal).map(function (t) { return { label: Hh.vaccName({ type: t.key }, p.animal), value: t.key }; }));
    }
    (isNew ? pickType() : Promise.resolve(v.type)).then(function (type) {
      if (!type) return;
      v.type = type;
      var vt = Hh.vaccType(p.animal, type), months = vt ? vt.months : 12;
      if (isNew) v.due = Hh.addMonths(v.date, months);
      var html = '<h2>' + esc(Hh.vaccName(v, p.animal)) + '</h2><form id="vf">'
        + (type === "other" ? GA.field("custom", T("vacc_custom_name"), v.customName, 'placeholder="' + esc(T("vacc_custom_hint")) + '"') : '')
        + (type === "l4r" && isNew ? '<p class="muted tiny">' + esc(T("vacc_l4r_hint")) + '</p>' : '')
        + GA.field("date", T("vacc_date"), v.date, 'type="date"')
        + GA.field("due", T("vacc_due"), v.due, 'type="date"') + '<p class="muted tiny">' + esc(T("vacc_due_tip", months % 12 === 0 ? (months / 12 === 1 ? T("age_year1") : T("age_years", months / 12)) : T("age_months", months))) + '</p>'
        + GA.field("note", T("vacc_note"), v.note, 'placeholder="' + esc(T("vacc_note_hint")) + '"')
        + '<button class="btn prim" type="submit">' + esc(T("save")) + '</button>'
        + (!isNew ? '<button class="btn" type="button" data-del>' + esc(T("delete")) + '</button>' : '')
        + '<button class="btn" type="button" data-x>' + esc(T("cancel")) + '</button></form>';
      GA.openDlg(html, function (box) {
        var f = box.querySelector("#vf");
        f.date.onchange = function () { if (f.date.value) f.due.value = Hh.addMonths(f.date.value, months) || ""; };
        box.querySelector("[data-x]").onclick = GA.closeDlg;
        var del = box.querySelector("[data-del]");
        if (del) del.onclick = function () { p.vaccs = p.vaccs.filter(function (x) { return !(x.type === v.type && x.date === v.date && (x.customName || "") === (v.customName || "")); }); GA.closeDlg(); done(); };
        f.addEventListener("submit", function (e) {
          e.preventDefault();
          var nv = { type: type, customName: f.custom ? f.custom.value.trim() || null : null, date: f.date.value || null, due: f.due.value || null, note: f.note.value.trim() || null };
          if (!isNew) p.vaccs = p.vaccs.filter(function (x) { return !(x.type === v.type && x.date === v.date && (x.customName || "") === (v.customName || "")); });
          p.vaccs.push(nv);
          if (isNew && type === "l4r" && nv.date) {
            var due = Hh.addMonths(nv.date, 36);
            p.vaccs.push({ type: "t", customName: null, date: nv.date, due: due, note: T("vacc_auto_note") });
            GA.toast(T("vacc_l4r_added", GA.fmtDate(due)));
          }
          GA.closeDlg(); done();
        });
      });
    });
  }

  function editWeight(p, w, done) {
    var isNew = !w;
    var html = '<h2>' + esc(T("w_title")) + '</h2><form id="wf">' + GA.field("date", T("w_date"), w ? w.date : Hh.today(), 'type="date"')
      + GA.field("kg", T("w_kg"), w ? GA.num(w.kg) : "", 'inputmode="decimal" placeholder="' + esc(T("w_kg_hint")) + '"')
      + '<p class="muted tiny">' + esc(T("w_tip")) + '</p><button class="btn prim" type="submit">' + esc(T("save")) + '</button>'
      + (!isNew ? '<button class="btn" type="button" data-del>' + esc(T("delete")) + '</button>' : '')
      + '<button class="btn" type="button" data-x>' + esc(T("cancel")) + '</button></form>';
    GA.openDlg(html, function (box) {
      var f = box.querySelector("#wf");
      box.querySelector("[data-x]").onclick = GA.closeDlg;
      var del = box.querySelector("[data-del]");
      if (del) del.onclick = function () { p.weights = p.weights.filter(function (x) { return x !== w && x.date !== w.date; }); GA.closeDlg(); done(); };
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var val = parseFloat(f.kg.value.replace(",", "."));
        if (!(val >= 0.1 && val <= 150) || !f.date.value) { GA.toast(T("w_invalid")); return; }
        p.weights = p.weights.filter(function (x) { return x.date !== f.date.value && (!w || x.date !== w.date); });
        p.weights.push({ date: f.date.value, kg: Math.round(val * 100) / 100 });
        GA.closeDlg(); done();
      });
    });
  }

  var UNITS = ["unit_tablet", "unit_ml", "unit_ie", "unit_drops", "unit_mg", "unit_piece", "unit_none"];
  function editMed(p, m, done) {
    var isNew = !m;
    m = m ? JSON.parse(JSON.stringify(m)) : { id: Fach.uid(), name: "", amount: "", unit: "unit_tablet", times: [], start: Hh.today(), end: null, note: null };
    function render() {
      var html = '<h2>' + esc(T(isNew ? "med_add_title" : "med_edit")) + '</h2><form id="mf">'
        + GA.field("name", T("med_name") + " *", m.name, 'placeholder="' + esc(T("med_name_hint")) + '"')
        + GA.field("amount", T("med_amount"), m.amount, 'inputmode="decimal" placeholder="' + esc(T("med_amount_hint")) + '"')
        + '<label class="field"><span>' + esc(T("med_unit_pick")) + '</span><select name="unit">' + UNITS.map(function (u) { return '<option value="' + u + '"' + (m.unit === u ? " selected" : "") + '>' + esc(T(u)) + '</option>'; }).join("") + '</select></label>'
        + '<div class="field"><span>' + esc(T("med_times")) + '</span><div class="doses">' + m.times.map(function (t, i) { return '<span class="dose on">' + esc(t) + ' <b data-rt="' + i + '">×</b></span>'; }).join("") + '</div>'
        + '<div class="codein"><input type="time" id="tnew" value="08:00"><button type="button" class="btn small" id="tadd">' + esc(T("med_time_add")) + '</button></div>'
        + (m.times.length ? '' : '<p class="muted tiny">' + esc(T("med_no_times_warn")) + '</p>') + '</div>'
        + GA.field("start", T("med_start"), m.start, 'type="date"') + GA.field("end", T("med_end"), m.end, 'type="date"')
        + GA.field("note", T("med_note"), m.note, 'placeholder="' + esc(T("med_note_hint")) + '"')
        + '<button class="btn prim" type="submit">' + esc(T("save")) + '</button>'
        + (!isNew ? '<button class="btn" type="button" data-del>' + esc(T("delete")) + '</button>' : '')
        + '<button class="btn" type="button" data-x>' + esc(T("cancel")) + '</button></form>';
      GA.openDlg(html, function (box) {
        var f = box.querySelector("#mf");
        function read() {
          m.name = f.name.value.trim(); m.amount = f.amount.value.trim(); m.unit = f.unit.value;
          m.start = f.start.value || null; m.end = f.end.value || null; m.note = f.note.value.trim() || null;
        }
        box.querySelector("[data-x]").onclick = GA.closeDlg;
        box.querySelector("#tadd").onclick = function () {
          read();
          var t = box.querySelector("#tnew").value;
          if (/^\d{2}:\d{2}$/.test(t) && m.times.indexOf(t) < 0) { m.times.push(t); m.times.sort(); }
          render();
        };
        box.querySelectorAll("[data-rt]").forEach(function (b) { b.onclick = function () { read(); m.times.splice(+b.getAttribute("data-rt"), 1); render(); }; });
        var del = box.querySelector("[data-del]");
        if (del) del.onclick = function () {
          GA.confirm(T("med_delete_confirm", m.name), T("delete"), true).then(function (ok) {
            if (!ok) return;
            p.meds = p.meds.filter(function (x) { return x.id !== m.id; });
            p.doses = p.doses.filter(function (d) { return d.medId !== m.id; });
            done();
          });
        };
        f.addEventListener("submit", function (e) {
          e.preventDefault();
          read();
          if (!m.name) { GA.toast(T("med_name_required")); return; }
          p.meds = p.meds.filter(function (x) { return x.id !== m.id; });
          p.meds.push(m);
          GA.closeDlg(); done();
        });
      });
    }
    render();
  }

  // ------------------------------------------------------------ Suchplakat

  GA.routes.plakat = function (parts) {
    getPet(parts[1]).then(function (p) {
      if (!p) return GA.go("#tiere");
      GA.setBar(T("poster_title"), true);
      var last = GA.load("plakat_tel", "");
      var html = '<form id="pf" class="card"><p class="muted small">' + esc(T("poster_intro2")) + '</p>'
        + GA.field("date", T("poster_date_req"), Hh.today(), 'type="date"')
        + GA.field("time", T("poster_time_req"), "", 'type="time"')
        + GA.field("where", T("poster_where_req"), "", 'placeholder="' + esc(T("poster_where_hint")) + '"')
        + GA.area("features", T("poster_features"), p.looks, T("poster_features_hint"), 2) + (p.looks ? '<p class="muted tiny">' + esc(T("poster_features_from_card")) + '</p>' : '')
        + GA.field("phone", T("poster_phone_req"), last, 'type="tel" inputmode="tel" placeholder="' + esc(T("poster_phone_hint")) + '"')
        + GA.field("reward", T("poster_reward"), "", 'placeholder="' + esc(T("poster_reward_hint")) + '"')
        + (p.chip ? '<p class="muted tiny">' + esc(T("poster_chip_note")) + '</p>' : '')
        + '<button class="btn prim" type="submit">' + esc(T("poster_create")) + '</button></form>'
        + '<button class="btn" id="tips">' + esc(T("poster_tips_btn")) + '</button>';
      GA.h(html);
      document.getElementById("tips").onclick = function () {
        GA.openDlg('<h2>' + esc(T("poster_tips_title")) + '</h2><p class="pre small">' + esc(T("poster_tips")) + '</p><button class="btn" data-x>' + esc(T("close")) + '</button>', function (box) { box.querySelector("[data-x]").onclick = GA.closeDlg; });
      };
      document.getElementById("pf").addEventListener("submit", function (e) {
        e.preventDefault();
        var f = e.target, miss = [];
        if (!f.time.value) miss.push(T("poster_miss_time"));
        if (!f.where.value.trim()) miss.push(T("poster_miss_where"));
        if (!f.phone.value.trim()) miss.push(T("poster_miss_phone"));
        if (miss.length) {
          GA.openDlg('<h2>' + esc(T("poster_missing_title")) + '</h2><p class="pre">' + esc(T("poster_missing", miss.join("\n• "))) + '</p><button class="btn" data-x>' + esc(T("ok")) + '</button>', function (box) { box.querySelector("[data-x]").onclick = GA.closeDlg; });
          return;
        }
        GA.save("plakat_tel", f.phone.value.trim());
        poster(p, { when: T("poster_when_value", GA.fmtDate(f.date.value), f.time.value) + ", " + f.where.value.trim(), features: f.features.value.trim(), phone: f.phone.value.trim(), reward: f.reward.value.trim() });
      });
    });
  };

  function poster(p, d) {
    var b = Hh.breed(p.animal, p.breed), w = Hh.latestWeight(p.weights || []);
    var html = '<div class="poster printable">'
      + '<div class="phead1">' + esc(T(p.animal === Db.HUND ? "poster_head_dog" : "poster_head_cat")) + '</div>'
      + (p.photo ? '<img class="pphoto" data-img="' + esc(p.photo) + '" alt="">' : '<div class="pnophoto">' + esc(T("poster_no_photo")) + '</div>')
      + '<div class="pname">' + esc(p.name) + '</div>'
      + '<div class="pline">' + esc([b ? Hh.breedName(b) : null, sexText(p)].filter(Boolean).join(" · ")) + '</div>'
      + (p.birthday ? '<div class="pline">' + esc(T("poster_age", ageText(p.birthday))) + '</div>' : '')
      + (w ? '<div class="pline">' + esc(T("poster_weight", kg(w.kg))) + '</div>' : '')
      + (d.features ? '<div class="pline">' + esc(T("poster_features_line", d.features)) + '</div>' : '')
      + (p.chip ? '<div class="pline">' + esc(T("poster_chipped")) + '</div>' : '')
      + '<div class="pseen">' + esc(T("poster_seen", d.when)) + '</div>'
      + (d.reward ? '<div class="pline"><b>' + esc(T("poster_reward_line", d.reward)) + '</b></div>' : '')
      + '<div class="pcall">' + esc(T("poster_call")) + '<br><span>' + esc(d.phone) + '</span></div>'
      + '<div class="pfoot">' + esc(T("poster_footer")) + '</div></div>'
      + '<div class="noprint"><button class="btn prim" id="pr">' + esc(T("w_print")) + '</button><p class="muted tiny">' + esc(T("w_print_hint")) + '</p></div>';
    GA.h(html);
    document.getElementById("pr").onclick = function () { window.print(); };
  }
})();
