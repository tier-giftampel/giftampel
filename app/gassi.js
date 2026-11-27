/*
 * Tier-Giftampel – Gassi-Runde und Gefahrenstellen (private Notizen, nur im Browser dieses Geräts).
 * Standort nur auf Knopfdruck, einmalig, nie im Hintergrund. Teilen nur einzeln.
 */
(function () {
  "use strict";
  var GA = window.GA, T = GA.T, esc = GA.esc, H = Fach.Hazards;
  var RADII = [500, 1000, 2000, 5000];
  var here = null;   // letzter Standort dieser Sitzung {lat, lon, acc}

  function typeName(t) { return T("hz_type_" + t); }
  function locate() {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) return reject({ code: 2 });
      navigator.geolocation.getCurrentPosition(function (pos) {
        here = { lat: pos.coords.latitude, lon: pos.coords.longitude, acc: pos.coords.accuracy };
        resolve(here);
      }, reject, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
    });
  }
  function locErr(e) { return T(e && e.code === 1 ? "hz_err_permission" : e && e.code === 2 ? "hz_err_off" : "hz_err_timeout"); }
  function radius() { var r = GA.load("umkreis", 2000); return RADII.indexOf(r) >= 0 ? r : 2000; }

  function ageText(s, now) {
    var d = H.ageDays(s, now);
    return d === 0 ? T("hz_age_today") : d === 1 ? T("hz_age_1") : T("hz_age_days", d);
  }

  function row(s, now) {
    var exp = H.expired(s, now);
    var dist = here && H.hasLocation(s) ? " · " + H.formatDistance(H.distance(here.lat, here.lon, s.lat, s.lon)) : "";
    return '<div class="row' + (exp ? " dim" : "") + '" data-go="#gefahr/' + esc(s.id) + '"><span class="ricon">' + H.emoji(s.type) + '</span><div class="t"><div class="n">'
      + esc(typeName(s.type)) + esc(dist) + '</div><div class="c">' + esc([s.place, ageText(s, now), exp ? T("hz_expired") : (s.validUntil ? T("hz_valid_until", GA.fmtDate(s.validUntil)) : T("hz_valid_forever"))].filter(Boolean).join(" · "))
      + '</div></div><span class="arr">›</span></div>';
  }

  // ------------------------------------------------------------ Übersicht / Gassi-Runde

  GA.routes.gassi = function showWalk(parts, query) {
    GA.setBar(T("hz_walk_head"), true);
    var showAll = query && query.alle === "1";
    Store.list("gefahren").then(function (all) {
      var now = Date.now(), r = radius();
      var html = '<p class="warnnote">' + esc(T("hz_private")) + '</p>'
        + '<button class="btn prim" id="mark">' + esc(T("hz_mark_here")) + '</button>'
        + '<button class="btn" data-go="#gefahr/neu">' + esc(T("hz_add_manual")) + '</button>'
        + '<div class="card" style="margin-top:12px"><h3>🦮 ' + esc(T("hz_walk_head")) + '</h3>'
        + '<button class="btn" id="loc">' + esc(T("hz_locate_btn")) + '</button>'
        + '<div class="chips" style="margin-top:8px"><span class="muted small" style="align-self:center">' + esc(T("hz_radius")) + '</span>'
        + RADII.map(function (x) { return '<button class="chip' + (x === r ? " on" : "") + '" data-r="' + x + '">' + esc(H.formatDistance(x)) + '</button>'; }).join("") + '</div>'
        + '<div id="walkinfo" class="small"></div></div><div id="hzlist"></div>';
      GA.h(html);
      function draw() {
        var box = document.getElementById("hzlist"), info = document.getElementById("walkinfo"), out = "";
        if (!all.length) { box.innerHTML = '<p class="note">' + esc(T("hz_empty")) + '</p>'; info.textContent = ""; return; }
        if (here && !showAll) {
          var near = all.filter(function (s) { return H.hasLocation(s) && H.distance(here.lat, here.lon, s.lat, s.lon) <= r; })
            .sort(function (a, b) { return H.distance(here.lat, here.lon, a.lat, a.lon) - H.distance(here.lat, here.lon, b.lat, b.lon); });
          info.innerHTML = '<p>' + esc(near.length ? T("hz_nearby_n", near.length, H.formatDistance(r)) : T("hz_nearby_none", H.formatDistance(r))) + '</p>';
          if (near.length) out += '<div class="list">' + near.map(function (s) { return row(s, now); }).join("") + '</div>';
          var rest = all.length - near.length;
          if (rest > 0) out += '<p class="muted small">' + esc(T("hz_outside_n", rest)) + '</p><button class="btn small" data-go="#gassi?alle=1">' + esc(T("hz_show_all")) + '</button>';
        } else {
          info.innerHTML = here ? "" : '<p class="muted">' + esc(T("hz_no_location")) + '</p>';
          var l = all.slice().sort(function (a, b) {
            if (here && H.hasLocation(a) && H.hasLocation(b)) return H.distance(here.lat, here.lon, a.lat, a.lon) - H.distance(here.lat, here.lon, b.lat, b.lon);
            return b.created - a.created;
          });
          out += '<h3 class="sect">' + esc(T("hz_all_head", all.length)) + '</h3><div class="list">' + l.map(function (s) { return row(s, now); }).join("") + '</div>';
        }
        box.innerHTML = out;
      }
      draw();
      document.querySelectorAll("[data-r]").forEach(function (b) {
        b.onclick = function () { GA.save("umkreis", +b.getAttribute("data-r")); showWalk(parts, query); };
      });
      document.getElementById("loc").onclick = function () {
        var info = document.getElementById("walkinfo");
        info.innerHTML = '<p class="muted">' + esc(T("hz_locating")) + '</p>';
        locate().then(draw, function (e) { info.innerHTML = '<p style="color:var(--rot)">' + esc(locErr(e)) + '</p>'; });
      };
      document.getElementById("mark").onclick = function () {
        var info = document.getElementById("walkinfo");
        info.innerHTML = '<p class="muted">' + esc(T("hz_locating")) + '</p>';
        locate().then(function (p) { GA.go("#gefahr/neu?lat=" + p.lat.toFixed(6) + "&lon=" + p.lon.toFixed(6) + "&acc=" + Math.round(p.acc)); },
          function (e) { info.innerHTML = '<p style="color:var(--rot)">' + esc(locErr(e)) + '</p>'; });
      };
    });
  };

  // ------------------------------------------------------------ Gefahrenstelle eintragen / bearbeiten

  GA.routes.gefahr = function (parts, query) {
    var id = parts[1];
    var start = id === "neu" ? Promise.resolve(null) : Store.list("gefahren").then(function (l) { return l.filter(function (x) { return x.id === id; })[0] || null; });
    start.then(function (orig) {
      var isNew = !orig, now = Date.now();
      var s = orig ? JSON.parse(JSON.stringify(orig)) : H.create("koeder", now);
      if (isNew && query.lat) { s.lat = parseFloat(query.lat); s.lon = parseFloat(query.lon); }
      var acc = query.acc ? +query.acc : null, photoNew = null;
      GA.setBar(T(isNew ? "hz_edit_new" : "hz_edit_edit"), true);

      function render() {
        var exp = !isNew && H.expired(s, now), vd = H.validDays(s.type);
        var html = (exp ? '<div class="warnbox">' + esc(T("hz_expired")) + ' <button class="btn small" id="still">' + esc(T("hz_still_yes")) + '</button></div>' : '')
          + '<form id="hf" class="card"><label class="field"><span>' + esc(T("hz_type_label")) + '</span><select name="type">'
          + H.TYPES.map(function (t) { return '<option value="' + t + '"' + (s.type === t ? " selected" : "") + '>' + H.emoji(t) + " " + esc(typeName(t)) + '</option>'; }).join("") + '</select></label>'
          + '<p class="muted small">' + esc(vd ? T("hz_valid_days", vd) : T("hz_valid_none")) + (s.validUntil && !isNew ? " · " + esc(T("hz_valid_until", GA.fmtDate(s.validUntil))) : "") + '</p>'
          + '<div class="field"><span>' + esc(T("hz_where")) + '</span><div>'
          + (H.hasLocation(s) ? esc(T("hz_where_set", s.lat.toFixed(5), s.lon.toFixed(5))) + (acc ? ' <span class="muted small">' + esc(T("hz_accuracy", acc)) + '</span>' : '') : '<span class="muted small">' + esc(T("hz_where_none")) + '</span>')
          + '</div><button type="button" class="btn small" id="take">' + esc(T("hz_take_location")) + '</button>'
          + '<button type="button" class="btn small" id="paste">' + esc(T("hz_paste_location")) + '</button>'
          + (H.hasLocation(s) ? '<a class="btn small" target="_blank" rel="noopener" href="' + esc(H.mapsUrl(s)) + '">' + esc(T("hz_check_map")) + '</a>' : '') + '</div>'
          + GA.field("place", T("hz_place_hint"), s.place)
          + GA.area("note", T("hz_note"), s.note, T("hz_note_hint"), 3)
          + '<div class="field"><span>' + esc(T("hz_photo")) + '</span>'
          + (photoNew || s.photo ? '<img class="hero-img" data-img="' + esc(photoNew || s.photo) + '" alt="">' : '')
          + '<button type="button" class="btn small" id="ph">' + esc(T("take_photo")) + '</button></div>'
          + '<button class="btn prim" type="submit">' + esc(T("save")) + '</button></form>';
        if (!isNew) {
          html += '<div class="card"><p class="muted small">' + esc(T("hz_created", GA.fmtDate(s.created))) + '</p>'
            + (H.hasLocation(s) ? '<a class="btn" target="_blank" rel="noopener" href="' + esc(H.mapsUrl(s)) + '">' + esc(T("hz_show_map")) + '</a>' : '')
            + '<button class="btn" id="share">' + esc(T("hz_share")) + '</button><p class="muted tiny">' + esc(T("hz_only_single")) + '</p>'
            + '<button class="btn" id="del">' + esc(T("hz_delete")) + '</button></div>';
        }
        if (s.type === "koeder") {
          var ctry = GA.load("land", null) || guessCountry(), num = H.policeNumber(ctry);
          html += '<div class="card"><h3>' + esc(T("hz_report_head")) + '</h3><a class="btn" target="_blank" rel="noopener" href="' + esc(H.dogorama(Db.lang)) + '">' + esc(T("hz_report_btn")) + '</a>'
            + '<p class="muted tiny">' + esc(T("hz_report_countries")) + '</p><p class="muted tiny">' + esc(T("hz_report_privacy")) + '</p>'
            + '<p class="small"><b>' + esc(T("hz_police_note")) + '</b></p><a class="btn red" href="tel:' + num + '">' + esc(T("hz_police_btn", num)) + '</a>'
            + '<p class="muted tiny">' + esc(T("hz_police_country", countryName(ctry) || T("hz_police_other_short"), num)) + ' <button class="linkbtn" id="ctry">' + esc(T("hz_police_change")) + '</button></p></div>';
        }
        GA.h(html);
        wire();
      }

      function readForm() {
        var f = document.getElementById("hf");
        var t = f.type.value;
        if (t !== s.type) { s.type = t; H.extend(s, isNew ? s.created : Date.now()); }
        s.place = f.place.value.trim().slice(0, 200) || null;
        s.note = f.note.value.trim().slice(0, 1000) || null;
      }

      function wire() {
        var f = document.getElementById("hf");
        f.type.onchange = function () { readForm(); render(); };
        document.getElementById("take").onclick = function () {
          readForm();
          GA.toast(T("hz_locating"));
          locate().then(function (p) { s.lat = p.lat; s.lon = p.lon; acc = Math.round(p.acc); render(); }, function (e) { GA.toast(locErr(e)); });
        };
        document.getElementById("paste").onclick = function () {
          readForm();
          GA.openDlg('<h3>' + esc(T("hz_paste_location")) + '</h3><textarea id="ptext" rows="4" placeholder="49.4812, 8.4401"></textarea><button class="btn prim" id="pok">' + esc(T("ok")) + '</button><button class="btn" data-x>' + esc(T("cancel")) + '</button>', function (box) {
            box.querySelector("[data-x]").onclick = GA.closeDlg;
            box.querySelector("#pok").onclick = function () {
              var txt = box.querySelector("#ptext").value, c = H.parseCoords(txt);
              GA.closeDlg();
              if (!c) { GA.toast(T(/goo\.gl/.test(txt) ? "hz_resolve_failed" : "hz_no_coords")); return; }
              s.lat = c[0]; s.lon = c[1]; acc = null; render();
            };
          });
        };
        document.getElementById("ph").onclick = function () {
          readForm();
          GA.pickPhoto().then(function (blob) {
            if (!blob) return;
            Store.putImg(blob).then(function (pid) { if (photoNew) Store.delImg(photoNew); photoNew = pid; render(); });
          });
        };
        f.addEventListener("submit", function (e) {
          e.preventDefault();
          readForm();
          var old = s.photo;
          if (photoNew) { s.photo = photoNew; photoNew = null; }
          Store.upsert("gefahren", s).then(function () {
            if (old && old !== s.photo) Store.delImg(old);
            GA.toast(T("hz_saved"));
            GA.replace("#gefahr/" + s.id);
          });
        });
        var still = document.getElementById("still");
        if (still) still.onclick = function () {
          H.extend(s, Date.now());
          Store.upsert("gefahren", s).then(function () { GA.toast(T("hz_extended", GA.fmtDate(s.validUntil))); render(); });
        };
        var share = document.getElementById("share");
        if (share) share.onclick = function () {
          var detail = [s.place ? "📍 " + s.place : null, s.note].filter(Boolean).join("\n");
          var msg = T("hz_share_msg", typeName(s.type), detail, GA.fmtDate(s.created), H.hasLocation(s) ? H.mapsUrl(s) : "").replace(/\n\n\n/g, "\n\n");
          GA.share({ text: msg });
        };
        var del = document.getElementById("del");
        if (del) del.onclick = function () {
          GA.confirm(T("hz_delete_confirm"), T("hz_delete"), true).then(function (ok) {
            if (!ok) return;
            Store.remove("gefahren", s.id).then(function (gone) { if (gone && gone.photo) Store.delImg(gone.photo); history.back(); });
          });
        };
        var ctry = document.getElementById("ctry");
        if (ctry) ctry.onclick = function () {
          readForm();
          var cur = GA.load("land", null);
          GA.choose(T("hz_police_pick"), [{ label: T("hz_police_auto_opt"), value: "auto", on: !cur }].concat(H.COUNTRIES.map(function (c) {
            return { label: (countryName(c) || T("hz_police_other_short")) + " · " + H.policeNumber(c), value: c, on: cur === c };
          }))).then(function (v) {
            if (v == null) return;
            GA.save("land", v === "auto" ? null : v);
            render();
          });
        };
      }
      GA.cleanup = function () { if (photoNew) Store.delImg(photoNew); };
      render();
    });
  };

  /** Land ohne Mobilfunknetz: aus der Spracheinstellung des Geräts (z. B. „de-DE“). */
  function guessCountry() {
    var l = (navigator.languages && navigator.languages[0]) || navigator.language || "";
    var m = /-([A-Za-z]{2})$/.exec(l);
    var c = m ? m[1].toUpperCase() : ({ de: "DE", it: "IT", tr: "TR", el: "GR", en: "GB" })[l.slice(0, 2)];
    return H.COUNTRIES.indexOf(c) >= 0 ? c : "EU";
  }
  function countryName(c) {
    if (!c || c === "EU") return null;
    try { return new Intl.DisplayNames([Db.LANG_CODES[Db.lang]], { type: "region" }).of(c); } catch (e) { return c; }
  }
})();
