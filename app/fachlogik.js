/*
 * Tier-Giftampel – weitere Fachlogik aus der Android-App 6.9, ohne Oberfläche:
 * Rezepte (Recipes.java), Pflanzenerkennung (PlantCheck.java), Gefahrenstellen (Hazards.java),
 * Impfungen, Rassen und Gewicht (Vaccines.java, Breeds.java, Health.java, Pets.java).
 */
(function (global) {
  "use strict";
  var Db = global.Db, Analyzer = global.Analyzer;

  function uid() {
    if (global.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "x" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  // ================================================================ Rezepte

  var Recipes = { DOG: "hund", CAT: "katze", BOTH: "beide", SNACK: "snack", MEAL: "mahlzeit" };

  Recipes.builtin = function (arr, lang) {
    var code = Db.LANG_CODES[lang], out = [];
    for (var i = 0; i < arr.length; i++) {
      var o = arr[i], t = o[code] || o.en || o.de, de = o.de;
      out.push({
        id: "b:" + o.key, builtinKey: o.key, animal: o.tier || "hund", kind: o.art || "snack", icon: o.icon || "🍽️",
        name: t.name || "", time: t.zeit || null, keeps: t.haltbarkeit || null, note: t.hinweis || null,
        ingredients: (t.zutaten || []).slice(), steps: (t.schritte || []).slice(), checkIngredients: (de.zutaten || []).slice()
      });
    }
    return out;
  };

  Recipes.forAnimal = function (r, animal) {
    return r.animal === Recipes.BOTH || r.animal === (animal === Db.HUND ? Recipes.DOG : Recipes.CAT);
  };

  Recipes.asProduct = function (r) {
    var p = Analyzer.newProduct();
    p.source = 2;
    p.name = r.builtinKey ? null : r.name;
    var ing = r.checkIngredients || r.ingredients || [];
    var text = ing.join(", ") + ", ";
    p.ingredientsDisplay = text.trim();
    p.ingredientTexts = [p.ingredientsDisplay];
    p.petOverride = Analyzer.PET_NONE;
    return p;
  };

  Recipes.check = function (r, animal) {
    var res = Analyzer.analyze(Recipes.asProduct(r), animal);
    if ((!r.ingredients || !r.ingredients.length) && (!r.checkIngredients || !r.checkIngredients.length)) res.level = Db.UNBEKANNT;
    return res;
  };

  // ---- Rezept aus Text erkennen (wie Recipes.parseText)
  var NB = "(?![\\p{L}\\p{N}])";
  var ING_WORDS = "zutaten|zutatenliste|du brauchst|ihr braucht|was du brauchst|ingredients?|you(?:'ll)? need|ingredienti|occorrente|malzemeler|gerekli malzemeler|υλικά|τα υλικά";
  var STEP_WORDS = "zubereitung|anleitung|so geht'?s|so wird'?s gemacht|herstellung|preparation|instructions|method|directions|preparazione|procedimento|hazırlanışı|yapılışı|hazırlanış|tarif|εκτέλεση|οδηγίες|παρασκευή|διαδικασία";
  var NOTE_WORDS = "hinweise?|tipps?|anmerkungen?|wichtig|notiz(?:en)?|notes?|tips?|hints?|consigli|consiglio|nota|note|avvertenz[ae]|notlar|not|ipuçları|ipucu|önemli|σημειώσεις|σημείωση|συμβουλές|συμβουλή";
  var KEEP_WORDS = "haltbarkeit|aufbewahrung|lagerung|storage|keeps|shelf life|conservazione|saklama|muhafaza|διατήρηση|φύλαξη";
  var NOTE_WORDS_INLINE = "hinweise?|tipps?|anmerkungen?|notes|tips|consigli|notlar|ipuçları|σημειώσεις|συμβουλές";
  var F = "iu";
  var ING_HEAD = new RegExp("^(" + ING_WORDS + ")" + NB + ".*$", F);
  var STEP_HEAD = new RegExp("^(" + STEP_WORDS + ")" + NB + ".*$", F);
  var NOTE_HEAD = new RegExp("^(" + NOTE_WORDS + ")" + NB + "\\s*(:?)\\s*(.*)$", F);
  var KEEP_HEAD = new RegExp("^(" + KEEP_WORDS + ")" + NB + "\\s*(:?)\\s*(.*)$", F);
  var QTY = new RegExp("^(ca\\.?\\s*)?[\\d½¼¾⅓][\\d,./½¼¾ –-]*\\s*(g|gr|kg|ml|l|cl|el|tl|stk\\.?|stück|tasse|tassen|prise|bund|dose|becher|tbsp|tsp|cup|cups|oz|lb|cucchia\\p{L}*|pz|yemek kaşığı|çay kaşığı|su bardağı|adet|κουτ\\.?\\p{L}*|φλ\\.?|τεμ\\.?)?" + NB + ".*$", F);
  var BULLET = /^[•·▪◦‣\-–*✓☐□]+\s*/u;
  var NUMBERED = /^(\d{1,2})[.)]\s+/;
  var FOR = "(?:\\s+(?:für|for|per|için|για)\\s[^:\\n]{1,25}:)?\\s*:?";
  var ING_INLINE = "(?<![\\p{L}\\p{N}])(" + ING_WORDS + ")" + NB + FOR;
  var STEP_INLINE = "(?<![\\p{L}\\p{N}])(" + STEP_WORDS + ")" + NB + "\\s*:?";
  var NOTE_INLINE = "(?<![\\p{L}\\p{N}])(" + NOTE_WORDS_INLINE + "|" + KEEP_WORDS + ")" + NB + "\\s*:?";
  var QTY_START = "(?<=\\s)(?:ca\\.?\\s*)?(?:\\d+(?:[,.]\\d+)?(?:\\s*[-–/]\\s*\\d+(?:[,.]\\d+)?)?|[½¼¾⅓])\\s*[½¼¾⅓]?\\s*(?=\\p{L})";
  var HEAD_COLON = new RegExp("^((?:" + ING_WORDS + "|" + STEP_WORDS + ")" + NB + "(?:\\s+(?:für|for|per|için|για)\\s[^:\\n]{1,25})?)\\s*:\\s*(.+)$", F);
  var INLINE_NUM = "(?<![\\p{L}\\p{N}.,/])(\\d{1,2})[.)]\\s+(?=[\\p{L}\"„“«(])";
  var CONNECTOR_END = /(?:\s(?:oder|und|bzw\.?|or|and|o|e|oppure|ya da|veya|ve|ή|και|bis|to|a)|[-–/(+])$/iu;
  var UNIT = /^(g|gr|kg|ml|l|cl|el|tl|stk\.?|stück|tasse|tassen|prise|prisen|bund|dose|dosen|becher|pck\.?|päckchen|tbsp|tsp|cups?|oz|lb|cucchia\p{L}*|pz|adet|κουτ\.?\p{L}*|φλ\.?|τεμ\.?)$/iu;

  function isUpper(c) { return c !== c.toLowerCase() && c === c.toUpperCase(); }
  function isLower(c) { return c !== c.toUpperCase() && c === c.toLowerCase(); }
  function isLetter(c) { return /\p{L}/u.test(c); }
  function stripBullet(s) { return s.replace(BULLET, "").trim(); }
  function clean(s) { return s.replace(/^[\s\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ue000-\uf8ff]+|[\s\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ue000-\uf8ff]+$/g, ""); }

  function isNoteHead(l) {
    var m = NOTE_HEAD.exec(l);
    if (m && (l.length < 30 || m[2].length > 0)) return true;
    m = KEEP_HEAD.exec(l);
    return !!(m && (l.length < 30 || m[2].length > 0));
  }

  function splitAt(out, src, from) {
    for (var i = from; i < out.length; i++) {
      var l = out[i], rx = new RegExp(src, "giu"), m;
      while ((m = rx.exec(l)) !== null) {
        if (m[0].length === 0) { rx.lastIndex++; continue; }
        if (!isUpper(l.charAt(m.index))) continue;
        var before = l.substring(0, m.index).trim(), head = m[0].trim(), after = l.substring(m.index + m[0].length).trim();
        if (!before.length && !after.length) return i;
        if (!after.length && head.length < 40 && i + 1 >= out.length) continue;
        out.splice(i, 1);
        var at = i;
        if (before.length) out.splice(at++, 0, before);
        out.splice(at, 0, head.replace(/\s*:$/, ""));
        if (after.length) out.splice(at + 1, 0, after);
        return at;
      }
    }
    return -1;
  }

  function splitInlineHeadings(lines0) {
    var lines = [], i;
    for (i = 0; i < lines0.length; i++) {
      var m = HEAD_COLON.exec(lines0[i]);
      if (m && m[2].trim().length) { lines.push(m[1].trim()); lines.push(m[2].trim()); } else lines.push(lines0[i]);
    }
    var ingLine = false, stepLine = false, noteLine = false;
    for (i = 0; i < lines.length; i++) {
      var l = stripBullet(lines[i]);
      if (l.length < 40 && ING_HEAD.test(l)) ingLine = true;
      else if (l.length < 40 && STEP_HEAD.test(l)) stepLine = true;
      else if (isNoteHead(l)) noteLine = true;
    }
    if (ingLine && stepLine && noteLine) return lines;
    var out = lines.slice(), pos = 0;
    if (!ingLine) pos = Math.max(0, splitAt(out, ING_INLINE, 0));
    var stepKnown = stepLine;
    if (!stepLine) { var p = splitAt(out, STEP_INLINE, pos); if (p >= 0) { pos = p; stepKnown = true; } }
    if (!noteLine && stepKnown) splitAt(out, NOTE_INLINE, pos);
    return out;
  }

  function hasManyQty(l) {
    var rx = new RegExp(QTY_START, "giu"), n = 0, s = " " + l, m;
    while ((m = rx.exec(s)) !== null) { if (m[0].length === 0) rx.lastIndex++; if (++n >= 2) return true; }
    return false;
  }

  function openParen(s) {
    var o = 0;
    for (var i = 0; i < s.length; i++) { var c = s.charAt(i); if (c === "(") o++; else if (c === ")" && o > 0) o--; }
    return o > 0;
  }

  function addPiece(out, p) {
    if (!p.length) return;
    p = p.replace(/[,;]+$/, "").trim();
    var w = p.split(/\s+/), firstWord = 0;
    while (firstWord < w.length && !isLetter(w[firstWord].charAt(0))) firstWord++;
    if (firstWord < w.length && QTY.test(p) && UNIT.test(w[firstWord])) firstWord++;
    var words = w.length - firstWord;
    if (firstWord > 0 && words >= 3) {
      var a = w[w.length - 2], b = w[w.length - 1], lowerBefore = false;
      for (var i = firstWord; i < w.length - 2; i++) if (isLower(w[i].charAt(0))) lowerBefore = true;
      if (lowerBefore && isUpper(a.charAt(0)) && isUpper(b.charAt(0)) && /^\p{L}{3,}$/u.test(b)) {
        out.push(p.substring(0, p.length - b.length).trim());
        out.push(b);
        return;
      }
    }
    out.push(p);
  }

  function splitIngredientsLine(l) {
    var out = [];
    if (!hasManyQty(l) && l.length <= 90) { out.push(l); return out; }
    var s = " " + l, rx = new RegExp(QTY_START, "giu"), last = 0, m;
    while ((m = rx.exec(s)) !== null) {
      if (m[0].length === 0) rx.lastIndex++;
      var at = m.index;
      if (at <= last) continue;
      var piece = s.substring(last, at).trim();
      if (!piece.length) continue;
      if (CONNECTOR_END.test(piece) || openParen(s.substring(0, at))) continue;
      addPiece(out, piece);
      last = at;
    }
    addPiece(out, s.substring(last).trim());
    return out;
  }

  function splitSteps(s) {
    var out = [], rx = new RegExp(INLINE_NUM, "gu"), cuts = [], expect = -1, first = 0, m;
    while ((m = rx.exec(s)) !== null) {
      var n = parseInt(m[1], 10);
      if (expect < 0) {
        if (n === 1 || (n === 2 && m.index > 0)) { expect = n + 1; first = n; cuts.push([m.index, m.index + m[0].length]); }
      } else if (n === expect) { expect++; cuts.push([m.index, m.index + m[0].length]); }
    }
    if (cuts.length >= 2 || (cuts.length === 1 && first === 2)) {
      var head = s.substring(0, cuts[0][0]).trim();
      if (head.length) out.push(head);
      for (var i = 0; i < cuts.length; i++) {
        var end = i + 1 < cuts.length ? cuts[i + 1][0] : s.length;
        var p = s.substring(cuts[i][1], end).trim();
        if (p.length) out.push(p);
      }
      return out;
    }
    if (s.length > 300) {
      var start = 0, sm = /[.!?]\s+(?=\p{Lu})/gu, mm;
      while ((mm = sm.exec(s)) !== null) {
        var ws = s.lastIndexOf(" ", mm.index) + 1;
        var token = s.substring(ws, mm.index + 1);
        if (token.length <= 4) continue;
        out.push(s.substring(start, mm.index + 1).trim());
        start = mm.index + mm[0].length;
      }
      if (start < s.length) out.push(s.substring(start).trim());
      return out;
    }
    out.push(s);
    return out;
  }

  function titleWord(x) {
    var b = "", start = true;
    for (var i = 0; i < x.length; i++) {
      var c = x.charAt(i);
      if (isLetter(c)) { b += start ? c : c.toLowerCase(); start = false; }
      else { b += c; start = c === "-" || c === "/"; }
    }
    return b;
  }

  function niceTitle(n) {
    var w = n.trim().split(/\s+/), caps = 0, letters = 0, i;
    for (i = 0; i < w.length; i++) {
      var x = w[i];
      var up = /\p{L}/u.test(x) && x === x.toUpperCase() && x !== x.toLowerCase();
      if (!up) break;
      caps++;
      for (var j = 0; j < x.length; j++) if (isLetter(x.charAt(j))) letters++;
    }
    if (caps === 0 || letters < 6) return n;
    var b = [];
    for (i = 0; i < caps; i++) b.push(titleWord(w[i]));
    var s = b.join(" ");
    if (caps < w.length) s += " – " + w.slice(caps).join(" ");
    return s;
  }

  function endsSentence(s) { var c = s.charAt(s.length - 1); return c === "." || c === "!" || c === "?" || c === ":"; }

  Recipes.parseText = function (text) {
    var d = { name: null, note: null, keeps: null, ingredients: [], steps: [], found: false };
    if (text == null) return d;
    if (text.length > 40000) text = text.substring(0, 40000);
    var lines = [], raw0 = text.replace(/\r/g, "\n").split("\n"), i;
    for (i = 0; i < raw0.length; i++) {
      var t = clean(raw0[i]);
      if (!t.length) continue;
      if (/^(https?:\/\/|www\.)/i.test(t) || /^\d{1,3}\s*(\/\s*\d{1,3})?$/.test(t) || /^(seite|page|pagina|sayfa|σελίδα)\s+\d+/iu.test(t)) continue;
      lines.push(t);
    }
    lines = splitInlineHeadings(lines);
    var ing = -1, step = -1;
    for (i = 0; i < lines.length; i++) {
      var l = stripBullet(lines[i]);
      if (ing < 0 && l.length < 40 && ING_HEAD.test(l)) ing = i;
      else if (step < 0 && l.length < 40 && STEP_HEAD.test(l)) step = i;
    }
    var limit = ing >= 0 ? ing : (step >= 0 ? step : Math.min(lines.length, 5));
    for (i = 0; i < limit; i++) {
      if (lines[i].length >= 3 && lines[i].length <= 80 && !QTY.test(lines[i])) { d.name = lines[i]; break; }
    }
    var noteFrom = -1;
    if (ing >= 0) {
      var end = step > ing ? step : lines.length;
      for (i = ing + 1; i < end; i++) {
        var li = stripBullet(lines[i]);
        if (!li.length) continue;
        if (step < 0 && isNoteHead(li)) { noteFrom = i; break; }
        if (step < 0 && li.length > 90 && !QTY.test(li) && !hasManyQty(li)) { step = i - 1; break; }
        d.ingredients = d.ingredients.concat(splitIngredientsLine(li));
      }
    } else {
      for (i = 0; i < lines.length; i++) {
        var rl0 = lines[i], bullet = BULLET.test(rl0), l2 = stripBullet(rl0);
        if ((QTY.test(l2) || bullet) && l2.length <= 90 && !NUMBERED.test(rl0)) d.ingredients.push(l2);
      }
    }
    if (step >= 0) {
      var cur = "", raw = [];
      for (i = step + 1; i < lines.length; i++) {
        var rl = lines[i], sl = stripBullet(rl);
        if (ING_HEAD.test(sl) && rl.length < 40) break;
        if (isNoteHead(sl)) { noteFrom = i; break; }
        var newItem = NUMBERED.test(rl) || BULLET.test(rl);
        var ll = sl.replace(NUMBERED, "");
        if (cur.length && (newItem || endsSentence(cur))) { raw.push(cur.trim()); cur = ""; }
        cur += (cur.length ? " " : "") + ll;
      }
      if (cur.length) raw.push(cur.trim());
      for (i = 0; i < raw.length; i++) d.steps = d.steps.concat(splitSteps(raw[i]));
    }
    var note = "";
    if (noteFrom >= 0) {
      var keep = null, target = "note";
      for (i = noteFrom; i < lines.length; i++) {
        var ln = stripBullet(lines[i]), km = KEEP_HEAD.exec(ln), nm = NOTE_HEAD.exec(ln);
        if (km && (ln.length < 30 || km[2].length > 0)) { if (keep == null) keep = ""; target = "keep"; ln = km[3]; }
        else if (nm && (ln.length < 30 || nm[2].length > 0)) { target = "note"; ln = nm[3]; }
        if (!ln.length) continue;
        if (target === "keep") { if (keep.length + ln.length > 2500) break; keep += (keep.length ? " " : "") + ln; }
        else { if (note.length + ln.length > 2500) break; note += (note.length ? " " : "") + ln; }
      }
      if (keep != null && keep.length) {
        if (keep.length <= 200) d.keeps = keep;
        else note += (note.length ? " " : "") + keep;
      }
    }
    if (ing > 1) {
      var n = "";
      for (i = 0; i < ing; i++) {
        if (lines[i] === d.name) continue;
        if (n.length + lines[i].length > 600) break;
        n += (n.length ? " " : "") + lines[i];
      }
      if (n.length) note = n + (note.length ? "\n\n" + note : "");
    }
    if (note.length) d.note = note;
    if (d.name != null) d.name = niceTitle(d.name);
    if (d.ingredients.length > 60) d.ingredients = d.ingredients.slice(0, 60);
    if (d.steps.length > 40) d.steps = d.steps.slice(0, 40);
    d.found = d.ingredients.length > 0;
    return d;
  };

  // ================================================================ Pflanzenerkennung

  var PlantCheck = { LOW_SCORE: 0.30, MAX_RESULTS: 3 };

  PlantCheck.parse = function (o) {
    var out = [], res = o && Array.isArray(o.results) ? o.results : [];
    for (var i = 0; i < res.length && out.length < PlantCheck.MAX_RESULTS; i++) {
      var r = res[i], sp = r && r.species;
      if (!sp) continue;
      out.push({
        score: +r.score || 0,
        scientific: sp.scientificNameWithoutAuthor || sp.scientificName || "",
        genus: sp.genus ? (sp.genus.scientificNameWithoutAuthor || sp.genus.scientificName || "") : null,
        family: sp.family ? (sp.family.scientificNameWithoutAuthor || sp.family.scientificName || "") : null,
        common: Array.isArray(sp.commonNames) && sp.commonNames.length ? sp.commonNames[0] : null,
        entries: [], level: Db.UNBEKANNT, entry: null
      });
    }
    return out;
  };

  PlantCheck.evaluate = function (cands, animal) {
    var r = { candidates: cands, level: Db.UNBEKANNT, warnFor: null, lowConfidence: false, noneInList: false, onlyHarmless: false }, anyInList = false;
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      c.level = Db.UNBEKANNT; c.entry = null;
      c.entries = Db.byLatin(c.scientific, c.genus);
      for (var j = 0; j < c.entries.length; j++) {
        var e = c.entries[j];
        if (e.neutral) continue;
        anyInList = true;
        var lv = e.level[animal];
        if (c.entry == null || lv > c.level) { c.level = lv; c.entry = e; }
      }
      if (c.level >= Db.GELB && (r.warnFor == null || c.level > r.level)) { r.level = c.level; r.warnFor = c; }
    }
    r.lowConfidence = !cands.length || cands[0].score < PlantCheck.LOW_SCORE;
    r.noneInList = !anyInList;
    if (r.warnFor == null) { r.level = Db.UNBEKANNT; r.onlyHarmless = anyInList; }
    return r;
  };

  PlantCheck.chosenLevel = function (c) { return c && c.entry ? c.level : Db.UNBEKANNT; };

  PlantCheck.otherWarning = function (r, chosen) {
    var w = null;
    for (var i = 0; i < r.candidates.length; i++) {
      var c = r.candidates[i];
      if (c === chosen || c.level < Db.GELB) continue;
      if (w == null || c.level > w.level) w = c;
    }
    return w;
  };

  PlantCheck.percent = function (s) { return Math.round(Math.max(0, Math.min(1, s)) * 100); };

  /** Foto an Pl@ntNet senden (eigener Schlüssel des Nutzers). Liefert {status, json, code}. */
  PlantCheck.identify = function (key, blob, organ, lang) {
    function once(lg) {
      var fd = new FormData();
      fd.append("organs", organ);
      fd.append("images", blob, "foto.jpg");
      var url = "https://my-api.plantnet.org/v2/identify/all?api-key=" + encodeURIComponent(key) + "&lang=" + lg
        + "&nb-results=" + PlantCheck.MAX_RESULTS + "&include-related-images=false";
      return fetch(url, { method: "POST", body: fd }).then(function (res) {
        return res.text().then(function (txt) {
          var st = res.status === 200 ? "ok" : res.status === 404 ? "notfound" : (res.status === 401 || res.status === 403) ? "key" : res.status === 429 ? "quota" : "other";
          var json = null;
          try { json = JSON.parse(txt); } catch (e) { /* egal */ }
          return { status: st, code: res.status, json: json };
        });
      }, function () { return { status: "offline", code: 0, json: null }; });
    }
    return once(lang).then(function (r) { return r.status === "other" && r.code === 400 && lang !== "en" ? once("en") : r; });
  };

  // ================================================================ Gefahrenstellen

  var Hazards = { TYPES: ["koeder", "scherben", "grannen", "eps", "blaualgen", "hund", "sonstiges"], DAY: 86400000 };

  Hazards.validDays = function (t) {
    if (t === "koeder" || t === "blaualgen") return 14;
    if (t === "scherben" || t === "sonstiges") return 30;
    if (t === "grannen") return 60;
    if (t === "eps") return 90;
    if (t === "hund") return 0;
    return 30;
  };
  Hazards.emoji = function (t) {
    return { koeder: "☠️", scherben: "🍾", grannen: "🌾", eps: "🐛", blaualgen: "💧", hund: "🐕" }[t] || "⚠️";
  };
  Hazards.create = function (type, now) {
    var s = { id: uid(), type: Hazards.TYPES.indexOf(type) >= 0 ? type : "sonstiges", created: now, validUntil: 0, lat: null, lon: null, note: null, place: null, photo: null };
    Hazards.extend(s, now);
    return s;
  };
  Hazards.extend = function (s, now) { var d = Hazards.validDays(s.type); s.validUntil = d > 0 ? now + d * Hazards.DAY : 0; };
  Hazards.expired = function (s, now) { return s.validUntil > 0 && now > s.validUntil; };
  Hazards.hasLocation = function (s) { return s.lat != null && s.lon != null && isFinite(s.lat) && isFinite(s.lon); };
  Hazards.ageDays = function (s, now) { return Math.max(0, Math.floor((now - s.created) / Hazards.DAY)); };
  Hazards.distance = function (lat1, lon1, lat2, lon2) {
    var r = 6371000, rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };
  Hazards.formatDistance = function (m) {
    if (m < 1000) return Math.round(m / 10) * 10 + " m";
    var s = (m / 1000).toFixed(1);
    return (Db.lang === Db.EN ? s : s.replace(".", ",")) + " km";
  };
  var NUM = "(-?\\d{1,3}(?:\\.\\d+)?)";
  var COORD = [
    new RegExp("!3d" + NUM + "!4d" + NUM, "g"),
    new RegExp("geo:" + NUM + ",\\s*" + NUM, "g"),
    new RegExp("[?&](?:q|query|ll|sll|center|destination|daddr)=(?:loc:)?" + NUM + "(?:,|%2C|\\s)+\\s*" + NUM, "g"),
    new RegExp("@" + NUM + "," + NUM, "g"),
    new RegExp("[?&]m?lat=" + NUM + "&m?(?:lon|lng)=" + NUM, "g"),
    new RegExp("#map=\\d{1,2}/" + NUM + "/" + NUM, "g"),
    new RegExp("(?<![\\d.])" + NUM + "\\s*[,;]\\s*" + NUM + "(?![\\d.])", "g")
  ];
  Hazards.parseCoords = function (text) {
    if (text == null) return null;
    var t = text;
    try { if (t.indexOf("%") >= 0) t = t + " " + decodeURIComponent(t.replace(/\+/g, "%2B")); } catch (e) { /* egal */ }
    for (var i = 0; i < COORD.length; i++) {
      var rx = COORD[i], m;
      rx.lastIndex = 0;
      while ((m = rx.exec(t)) !== null) {
        var la = parseFloat(m[1]), lo = parseFloat(m[2]);
        if (la >= -90 && la <= 90 && lo >= -180 && lo <= 180 && !(la === 0 && lo === 0) && (m[1].indexOf(".") >= 0 || m[2].indexOf(".") >= 0)) return [la, lo];
      }
    }
    return null;
  };
  Hazards.mapsUrl = function (s) { return "https://www.google.com/maps/search/?api=1&query=" + s.lat.toFixed(6) + "," + s.lon.toFixed(6); };
  Hazards.policeNumber = function (c) {
    c = (c || "").toUpperCase();
    return { DE: "110", AT: "133", CH: "117", LI: "117", IT: "112", GB: "999", GR: "100", CY: "100", TR: "112" }[c] || "112";
  };
  Hazards.COUNTRIES = ["DE", "AT", "CH", "IT", "GB", "TR", "GR", "EU"];
  Hazards.dogorama = function (lang) { return lang === Db.DE ? "https://dogorama.app/de-de/giftkoeder-melden/" : "https://dogorama.app/en-gb/danger-warnings/"; };

  // ================================================================ Tiere: Impfungen, Rassen, Gewicht

  var Health = { data: null };
  Health.init = function (texte) { Health.data = { breeds: texte.breeds, vaccines: texte.vaccines }; };
  function pickN(n) { var s = n[Db.lang]; return s || (Db.lang >= Db.TR ? n[1] : n[0]) || n[0]; }

  Health.breeds = function (animal) { return Health.data.breeds[animal === Db.HUND ? "dog" : "cat"]; };
  Health.breed = function (animal, key) {
    if (!key) return null;
    var l = Health.breeds(animal);
    for (var i = 0; i < l.length; i++) if (l[i].key === key) return l[i];
    return null;
  };
  Health.breedName = function (b) { return b ? pickN(b.n) : ""; };
  Health.range = function (b, sex) {
    var r = b.r;
    if (sex === "m") return [r[0], r[1]];
    if (sex === "f") return [r[2], r[3]];
    return [Math.min(r[0], r[2]), Math.max(r[1], r[3])];
  };
  Health.adultMonths = function (b) { return Math.max(b.r[1], b.r[3]) >= 35 ? 18 : 12; };

  Health.vaccTypes = function (animal) { return Health.data.vaccines[animal === Db.HUND ? "dog" : "cat"]; };
  Health.vaccType = function (animal, key) {
    var l = Health.vaccTypes(animal).concat(Health.vaccTypes(1 - animal));
    for (var i = 0; i < l.length; i++) if (l[i].key === key) return l[i];
    return null;
  };
  Health.vaccName = function (v, animal) {
    if (v.type === "other" && v.customName) return v.customName;
    var t = Health.vaccType(animal, v.type);
    return t ? pickN(t.n) : (v.customName || "?");
  };
  function vgroup(v) { return v.type === "other" ? "other:" + (v.customName || "").trim().toLowerCase() : v.type; }
  Health.latestVaccs = function (all) {
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var v = all[i], idx = -1;
      for (var j = 0; j < out.length; j++) if (vgroup(out[j]) === vgroup(v)) idx = j;
      if (idx < 0) out.push(v);
      else if (v.date && (!out[idx].date || v.date > out[idx].date)) out[idx] = v;
    }
    return out;
  };

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  Health.iso = function (d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
  Health.today = function () { return Health.iso(new Date()); };
  Health.parse = function (iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    return new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  };
  Health.addMonths = function (iso, m) {
    var d = Health.parse(iso);
    if (!d) return null;
    var day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + m);
    var last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return Health.iso(d);
  };
  Health.daysUntil = function (iso) {
    var d = Health.parse(iso);
    if (!d) return Infinity;
    return Math.round((d - Health.parse(Health.today())) / 86400000);
  };
  Health.daysUntilBirthday = function (iso) {
    var b = Health.parse(iso);
    if (!b) return Infinity;
    var t = Health.parse(Health.today());
    function at(y) { var last = new Date(y, b.getMonth() + 1, 0).getDate(); return new Date(y, b.getMonth(), Math.min(b.getDate(), last)); }
    var next = at(t.getFullYear());
    if (next < t) next = at(t.getFullYear() + 1);
    return Math.round((next - t) / 86400000);
  };
  Health.age = function (iso) {
    var b = Health.parse(iso);
    if (!b) return null;
    var now = new Date(), years = now.getFullYear() - b.getFullYear(), months = now.getMonth() - b.getMonth();
    if (now.getDate() < b.getDate()) months--;
    if (months < 0) { years--; months += 12; }
    return years < 0 ? null : [years, months];
  };
  Health.latestWeight = function (ws) {
    var s = (ws || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return s.length ? s[s.length - 1] : null;
  };
  /** Vergleich des letzten Gewichts mit der Spanne der Rasse. kind: none|growing|under|ok|over */
  Health.weightStatus = function (pet) {
    var st = { kind: "none", diff: 0, range: null, breed: Health.breed(pet.animal, pet.breed) };
    if (st.breed) st.range = Health.range(st.breed, pet.sex);
    var w = Health.latestWeight(pet.weights);
    if (!w || !st.range) return st;
    var age = Health.age(pet.birthday);
    if (age && age[0] * 12 + age[1] < Health.adultMonths(st.breed)) { st.kind = "growing"; return st; }
    if (w.kg < st.range[0]) { st.kind = "under"; st.diff = st.range[0] - w.kg; }
    else if (w.kg > st.range[1]) { st.kind = "over"; st.diff = w.kg - st.range[1]; }
    else st.kind = "ok";
    return st;
  };
  Health.bcsGroup = function (b) { return b <= 3 ? "bcs_g_thin" : b <= 5 ? "bcs_g_ideal" : b <= 7 ? "bcs_g_over" : "bcs_g_obese"; };
  Health.medActiveOn = function (m, date) {
    if (m.start && date < m.start) return false;
    return !m.end || date <= m.end;
  };
  Health.pruneDoses = function (pet) {
    var d = new Date(); d.setDate(d.getDate() - 60);
    var limit = Health.iso(d);
    pet.doses = (pet.doses || []).filter(function (x) { return x.date >= limit; });
  };

  global.Fach = { uid: uid, Recipes: Recipes, PlantCheck: PlantCheck, Hazards: Hazards, Health: Health };
})(window);
