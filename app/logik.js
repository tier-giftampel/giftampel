/*
 * Tier-Giftampel – Prüflogik für die Web-App.
 * 1:1 übertragen aus der Android-App (Db.java, Analyzer.java, Data.parseDb), Stand 6.9.
 * Ohne Oberfläche, damit sie getrennt getestet werden kann (test.html).
 */
(function (global) {
  "use strict";

  var HUND = 0, KATZE = 1;
  var GRUEN = 0, GELB = 1, ROT = 2, UNBEKANNT = -1;
  var DE = 0, EN = 1, IT = 2, TR = 3, EL = 4;
  var LANG_CODES = ["de", "en", "it", "tr", "el"];
  var AREA_FOOD = 0, AREA_PLANTS = 1, AREA_HOUSEHOLD = 2, AREA_MEDS = 3;

  var Db = {
    HUND: HUND, KATZE: KATZE, GRUEN: GRUEN, GELB: GELB, ROT: ROT, UNBEKANNT: UNBEKANNT,
    DE: DE, EN: EN, IT: IT, TR: TR, EL: EL, LANG_CODES: LANG_CODES,
    AREA_FOOD: AREA_FOOD, AREA_PLANTS: AREA_PLANTS, AREA_HOUSEHOLD: AREA_HOUSEHOLD, AREA_MEDS: AREA_MEDS,
    lang: DE,
    CATEGORIES: {},
    entries: [],
    scanKeys: []
  };

  function isStr(s) { return typeof s === "string"; }

  /** Text in der Anzeigesprache; fehlt er, bei Türkisch/Griechisch Englisch, sonst Deutsch. */
  function pick(arr) {
    var s = Db.lang < arr.length ? arr[Db.lang] : null;
    if (isStr(s) && s.length > 0) return s;
    if (Db.lang >= TR && isStr(arr[EN]) && arr[EN].length > 0) return arr[EN];
    return arr[DE];
  }
  Db.pick = pick;

  Db.areaOf = function (category) {
    if (category === "Medikamente") return AREA_MEDS;
    if (category === "Haushalt & Chemie") return AREA_HOUSEHOLD;
    if (category != null && (category.indexOf("pflanzen") >= 0 || category.indexOf("Pflanzen") >= 0 || category === "Schnittblumen & Balkon"
        || category === "Frühblüher & Stauden" || category === "Kräuter" || category === "Garten & Gehölze"))
      return AREA_PLANTS;
    return AREA_FOOD;
  };

  // ------------------------------------------------------------ Normalisierung

  function stripMarks(s) { return s.normalize("NFD").replace(/\p{M}+/gu, ""); }

  /** Für Treffer im Text: Kleinbuchstaben, Umlaute ausgeschrieben, Akzente weg, nur a–z/0–9/α–ω. */
  function norm(s) {
    if (s == null) return "";
    s = s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
    s = stripMarks(s);
    var b = "", space = true;
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === "ı") c = "i";
      else if (c === "ς") c = "σ";
      var ok = (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || (c >= "α" && c <= "ω");
      if (ok) { b += c; space = false; }
      else if (!space) { b += " "; space = true; }
    }
    if (b.length > 0 && b.charAt(b.length - 1) === " ") b = b.substring(0, b.length - 1);
    return b;
  }

  /** Für die Suche: wie norm, aber ä→a (tippfehlertolerant). */
  function normSearch(s) {
    if (s == null) return "";
    s = s.replace(/ß/g, "ss");
    s = stripMarks(s.toLowerCase());
    return norm(s);
  }
  Db.norm = norm;
  Db.normSearch = normSearch;

  // ------------------------------------------------------------ Einträge

  function Entry() {
    this.index = 0;
    this.category = null;
    this.names = [null, null, null, null, null];
    this.infos = [null, null, null, null, null];
    this.infosDog = [null, null, null, null, null];
    this.infosCat = [null, null, null, null, null];
    this.level = [0, 0];
    this.keys = [];
    this.searchExtra = [];
    this.latin = [];
    this.neutral = false;
    this.searchOnly = false;
    this.searchBlob = "";
    this._sortName = null; this._sortLang = -1; this._normKeys = null;
  }
  Entry.prototype.name = function () { return pick(this.names); };
  Entry.prototype.sortName = function () {
    if (this._sortLang !== Db.lang || this._sortName == null) { this._sortName = normSearch(this.name()); this._sortLang = Db.lang; }
    return this._sortName;
  };
  Entry.prototype.normKeys = function () {
    if (this._normKeys == null) {
      var l = [], i;
      for (i = 0; i < this.keys.length; i++) { var k = this.keys[i]; l.push(normSearch(k.charAt(0) === "=" ? k.substring(1) : k)); }
      for (i = 0; i < this.searchExtra.length; i++) l.push(normSearch(this.searchExtra[i]));
      this._normKeys = l;
    }
    return this._normKeys;
  };
  Entry.prototype.categoryName = function () {
    var c = Db.CATEGORIES[this.category];
    return c == null ? this.category : pick(c);
  };
  Entry.prototype.infoFor = function (animal) {
    var base = pick(this.infos);
    var ex = animal === HUND ? this.infosDog : this.infosCat;
    var L = Db.lang;
    var extra = ex[L] != null ? ex[L] : (L >= TR && ex[EN] != null ? ex[EN] : ex[DE]);
    if (extra == null || extra.length === 0) return base;
    if (base == null || base.length === 0) return extra;
    return base + "\n\n" + Db.animalLabel(animal) + ": " + extra;
  };

  Db.animalLabel = function (animal) {
    var n = [["Hund", "Dog", "Cane", "Köpek", "Σκύλος"], ["Katze", "Cat", "Gatto", "Kedi", "Γάτα"]];
    return n[animal][Db.lang];
  };

  function keysFor(e) {
    var out = [];
    if (e.searchOnly) return out;
    for (var i = 0; i < e.keys.length; i++) {
      var k = e.keys[i];
      var whole = k.charAt(0) === "=";
      var raw = whole ? k.substring(1) : k;
      var key = { norm: norm(raw), whole: false, entry: e, original: raw };
      key.whole = whole || key.norm.length <= 4;
      if (key.norm.length > 0) out.push(key);
    }
    return out;
  }

  function add(e) {
    e.index = Db.entries.length;
    Db.entries.push(e);
    var ks = keysFor(e);
    for (var i = 0; i < ks.length; i++) Db.scanKeys.push(ks[i]);
  }

  function finish() {
    // Längste Schlüssel zuerst (stabil, wie Collections.sort)
    Db.scanKeys.sort(function (a, b) { return b.norm.length - a.norm.length; });
    for (var i = 0; i < Db.entries.length; i++) {
      var e = Db.entries[i], blob = " ", j;
      for (j = 0; j < e.names.length; j++) if (e.names[j] != null) blob += normSearch(e.names[j]) + " ";
      for (j = 0; j < e.keys.length; j++) {
        var k = e.keys[j], raw = k.charAt(0) === "=" ? k.substring(1) : k;
        blob += normSearch(raw) + " " + norm(raw) + " ";
      }
      for (j = 0; j < e.searchExtra.length; j++) blob += normSearch(e.searchExtra[j]) + " " + norm(e.searchExtra[j]) + " ";
      e.searchBlob = blob;
    }
  }

  function opt(o, k) { return o.hasOwnProperty(k) && o[k] != null ? String(o[k]) : null; }

  /** Wie Data.parseDb: Giftliste + Übersetzungen laden. */
  Db.load = function (liste, i18n, categories) {
    Db.entries = []; Db.scanKeys = [];
    Db.CATEGORIES = categories || {};
    var arr = liste.eintraege;
    for (var i = 0; i < arr.length; i++) {
      var o = arr[i], e = new Entry(), j;
      var de = o.n;
      e.names[DE] = de;
      e.category = o.c != null ? o.c : "Pflanzen & Sonstiges";
      e.level[HUND] = o.h | 0;
      e.level[KATZE] = o.k | 0;
      e.infos[DE] = o.i != null ? String(o.i) : "";
      e.infosDog[DE] = opt(o, "ih");
      e.infosCat[DE] = opt(o, "ik");
      e.neutral = o.x === true;
      e.searchOnly = o.nurSuche === true;
      for (j = 0; j < o.s.length; j++) e.keys.push(o.s[j]);
      if (o.sx) for (j = 0; j < o.sx.length; j++) e.searchExtra.push(o.sx[j]);
      if (o.lat) for (j = 0; j < o.lat.length; j++) e.latin.push(o.lat[j]);
      var t = i18n ? i18n[de] : null;
      if (t) {
        for (var l = 1; l < LANG_CODES.length; l++) {
          var x = t[LANG_CODES[l]];
          if (!x) continue;
          e.names[l] = opt(x, "n");
          e.infos[l] = opt(x, "i");
          e.infosDog[l] = opt(x, "ih");
          e.infosCat[l] = opt(x, "ik");
          if (x.s) for (j = 0; j < x.s.length; j++) {
            var w = x.s[j];
            e.searchExtra.push(w);
            if (l >= TR && !e.neutral && w.trim().length >= 4) {
              var ascii = /^[\x00-\x7F]+$/.test(w);
              e.keys.push(ascii ? "=" + w.trim() : w.trim());
            }
          }
        }
      }
      add(e);
    }
    finish();
  };

  /** Findet alle Einträge, deren Schlüsselwörter im Text vorkommen (ohne Neutralisierer). */
  Db.findIn = function (text) {
    var out = [];
    var t = norm(text);
    if (t.length === 0) return out;
    var used = new Uint8Array(t.length);
    var seen = new Uint8Array(Db.entries.length);
    for (var n = 0; n < Db.scanKeys.length; n++) {
      var k = Db.scanKeys[n], from = 0;
      while (true) {
        var i = t.indexOf(k.norm, from);
        if (i < 0) break;
        from = i + 1;
        var end = i + k.norm.length;
        if (k.whole) {
          if (i > 0 && t.charAt(i - 1) !== " ") continue;
          if (end < t.length && t.charAt(end) !== " ") continue;
        }
        var free = true, j;
        for (j = i; j < end; j++) if (used[j]) { free = false; break; }
        if (!free) continue;
        for (j = i; j < end; j++) used[j] = 1;
        if (!k.entry.neutral && !seen[k.entry.index]) {
          seen[k.entry.index] = 1;
          out.push({ entry: k.entry, keyword: k.original });
        }
      }
    }
    return out;
  };

  function rank(e, q) {
    var name = e.sortName();
    if (name === q) return 0;
    var nk = e.normKeys();
    for (var i = 0; i < nk.length; i++) if (nk[i] === q) return 0;
    return name.indexOf(q) === 0 ? 1 : 2;
  }

  function cmpStr(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  /** Suche für die Giftliste. filterLevel: -1 = alle; area: -1 = alle. */
  Db.search = function (query, animal, filterLevel, area) {
    if (area === undefined) area = -1;
    var q1 = normSearch(query), q2 = norm(query);
    var out = [], i;
    for (i = 0; i < Db.entries.length; i++) {
      var e = Db.entries[i];
      if (e.neutral) continue;
      if (filterLevel >= 0 && e.level[animal] !== filterLevel) continue;
      if (area >= 0 && Db.areaOf(e.category) !== area) continue;
      if (q1.length > 0 && e.searchBlob.indexOf(q1) < 0 && e.searchBlob.indexOf(q2) < 0) continue;
      out.push(e);
    }
    var hasQ = q1.length > 0;
    var rk = {};
    if (hasQ) for (i = 0; i < out.length; i++) rk[out[i].index] = rank(out[i], q1);
    out.sort(function (a, b) {
      if (hasQ && rk[a.index] !== rk[b.index]) return rk[a.index] - rk[b.index];
      return cmpStr(a.sortName(), b.sortName());
    });
    return out;
  };

  // ------------------------------------------------------------ Pflanzenerkennung (lateinische Namen)

  function latNorm(s) {
    if (s == null) return "";
    return s.toLowerCase().replace(/×/g, " ").replace(/ x /g, " ").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
  }

  /** Einträge zu einem wissenschaftlichen Namen: zuerst genaue Art, sonst die Gattung. Höchste Stufe zuerst. */
  Db.byLatin = function (scientificName, genus) {
    var sci = latNorm(scientificName);
    var parts = sci.split(" ");
    var species = parts.length >= 2 ? parts[0] + " " + parts[1] : null;
    var gen = genus != null && genus.length > 0 ? latNorm(genus).split(" ")[0] : (parts.length > 0 ? parts[0] : "");
    var exact = [], byGenus = [];
    for (var i = 0; i < Db.entries.length; i++) {
      var e = Db.entries[i];
      for (var j = 0; j < e.latin.length; j++) {
        var n = latNorm(e.latin[j]);
        if (n.indexOf(" ") > 0) {
          if (species != null && n === species && exact.indexOf(e) < 0) exact.push(e);
        } else if (n === gen && byGenus.indexOf(e) < 0) byGenus.push(e);
      }
    }
    var out = exact.length === 0 ? byGenus : exact;
    out.sort(function (a, b) { return Math.max(b.level[0], b.level[1]) - Math.max(a.level[0], a.level[1]); });
    return out;
  };

  // ================================================================ Analyzer

  var K_ENTRY = 0, K_DOGFOOD_FOR_CAT = 1, K_CATFOOD_FOR_DOG = 2, K_SALT = 3, K_FAT = 4, K_SUGAR = 5, K_COSMETIC = 6;
  var PET_NONE = 0, PET_DOG = 1, PET_CAT = 2, PET_BOTH = 3, PET_UNKNOWN_SPECIES = 4;
  var SRC_OFF = 0, SRC_OPFF = 1;

  function newProduct() {
    return {
      code: null, name: null, brand: null, imageUrl: null, source: SRC_OFF, petOverride: -1,
      ingredientsDisplay: null, ingredientTexts: [], ingredientTags: [], categoryTags: [],
      salt: NaN, fat: NaN, sugars: NaN
    };
  }

  var DOG_WORDS = ["hundefutter", "hundenahrung", "hundesnack", "hundesnacks", "hundeleckerli",
    "hundekuchen", "hundekekse", "kauartikel", "fuer hunde", "dog food", "dogs food", "dog foods", "dog treat",
    "dog treats", "dog snack", "dog snacks", "dog chew", "dog chews", "for dogs", "per cani", "pour chiens",
    "pour chien", "cibo per cani", "alleinfuttermittel fuer hunde", "ergaenzungsfuttermittel fuer hunde"];
  var CAT_WORDS = ["katzenfutter", "katzennahrung", "katzensnack", "katzensnacks", "katzenleckerli",
    "fuer katzen", "cat food", "cats food", "cat foods", "cat treat", "cat treats", "cat snack", "cat snacks",
    "for cats", "per gatti", "pour chats", "pour chat", "cibo per gatti", "katzenmilch",
    "alleinfuttermittel fuer katzen", "ergaenzungsfuttermittel fuer katzen"];
  var PET_WORDS = ["pet food", "pet foods", "tierfutter", "tiernahrung", "heimtierfutter", "futtermittel"];
  var PET_HINTS = ["alleinfuttermittel", "ergaenzungsfuttermittel", "einzelfuttermittel",
    "tierische nebenerzeugnisse", "analytische bestandteile", "rohprotein", "rohasche", "rohfaser",
    "animal derivatives", "complete feed", "complementary feed", "analytical constituents", "crude protein",
    "sottoprodotti di origine animale", "alimento completo", "alimento complementare", "componenti analitici",
    "proteina grezza", "sous produits animaux", "aliment complet"];
  var DOG_SPECIES = ["hund", "hunde", "hundes", "welpe", "welpen", "dog", "dogs", "puppy", "puppies",
    "cane", "cani", "cucciolo", "cuccioli", "chien", "chiens", "chiot"];
  var CAT_SPECIES = ["katze", "katzen", "kitten", "kater", "cat", "cats", "gatto", "gatti",
    "gattino", "gattini", "chat", "chats", "chaton"];

  function containsAny(hay, words) { for (var i = 0; i < words.length; i++) if (hay.indexOf(words[i]) >= 0) return true; return false; }
  function hasWord(hay, words) { for (var i = 0; i < words.length; i++) if (hay.indexOf(" " + words[i] + " ") >= 0) return true; return false; }

  function petKind(p) {
    if (p.petOverride >= 0) return p.petOverride;
    var hay = " ", i;
    for (i = 0; i < p.categoryTags.length; i++) hay += norm(p.categoryTags[i]) + " ";
    hay += norm(p.name) + " " + norm(p.brand) + " ";
    var full = hay;
    for (i = 0; i < p.ingredientTexts.length; i++) full += norm(p.ingredientTexts[i]) + " ";
    var dog = containsAny(full, DOG_WORDS), cat = containsAny(full, CAT_WORDS);
    if (dog && cat) return PET_BOTH;
    if (dog) return PET_DOG;
    if (cat) return PET_CAT;
    var isPet = p.source === SRC_OPFF || containsAny(hay, PET_WORDS) || containsAny(full, PET_HINTS);
    if (!isPet) return PET_NONE;
    var d = hasWord(full, DOG_SPECIES), k = hasWord(full, CAT_SPECIES);
    if (d && !k) return PET_DOG;
    if (k && !d) return PET_CAT;
    return d ? PET_BOTH : PET_UNKNOWN_SPECIES;
  }

  function petFor(pet, animal) {
    return pet === PET_BOTH || pet === PET_UNKNOWN_SPECIES
      || (animal === HUND && pet === PET_DOG) || (animal === KATZE && pet === PET_CAT);
  }

  function nonEmpty(s) { return s != null && s.trim().length > 0; }

  function isPlant(p) { return p.plantLatin != null && String(p.plantLatin).trim().length > 0; }

  /** Gespeicherte Pflanze: Bewertung allein über den lateinischen Namen und die Giftliste. */
  function analyzePlant(p, animal) {
    var r = { level: UNBEKANNT, petFood: false, petFoodOther: false, hasIngredients: false, cosmetic: false, plant: true, findings: [] };
    var es = Db.byLatin(p.plantLatin, p.plantGenus);
    for (var i = 0; i < es.length; i++) {
      if (es[i].neutral) continue;
      r.findings.push({ level: es[i].level[animal], kind: K_ENTRY, entry: es[i] });
    }
    r.findings.sort(function (a, b) { return b.level - a.level; });
    for (i = 0; i < r.findings.length; i++) r.level = Math.max(r.level, r.findings[i].level);
    return r;
  }

  function analyze(p, animal) {
    if (isPlant(p)) return analyzePlant(p, animal);
    var r = { level: UNBEKANNT, petFood: false, petFoodOther: false, hasIngredients: false, cosmetic: false, findings: [] };
    var text = "", i;
    if (p.name != null) text += p.name + " . ";
    var texts = [];
    if (nonEmpty(p.ingredientsDisplay)) texts.push(p.ingredientsDisplay);
    else for (i = 0; i < p.ingredientTexts.length; i++) if (nonEmpty(p.ingredientTexts[i])) { texts.push(p.ingredientTexts[i]); break; }
    for (i = 0; i < texts.length; i++) { text += stripSuggestions(texts[i]) + " . "; r.hasIngredients = true; }
    if (texts.length === 0) for (i = 0; i < p.ingredientTags.length; i++) {
      var s = p.ingredientTags[i];
      if (!validTag(s)) continue;
      text += s + " . ";
      r.hasIngredients = true;
    }
    if (alcoholicCategory(p)) text += " alkohol . ";

    var pet = petKind(p);
    var forThis = petFor(pet, animal);
    var forOther = !forThis && pet !== PET_NONE;
    r.petFood = forThis;
    r.petFoodOther = forOther;

    var cosmetic = pet === PET_NONE && isCosmetic(p.name, text);
    r.cosmetic = cosmetic;
    var ms = Db.findIn(text);
    for (i = 0; i < ms.length; i++) {
      var m = ms[i], lvl = m.entry.level[animal];
      if (cosmetic && lvl < ROT && Db.areaOf(m.entry.category) === AREA_FOOD) continue;
      if (forThis && lvl < ROT) continue;
      r.findings.push({ level: lvl, kind: K_ENTRY, entry: m.entry, keyword: m.keyword, value: 0 });
    }
    if (forOther) r.findings.push({ level: GELB, kind: animal === KATZE ? K_DOGFOOD_FOR_CAT : K_CATFOOD_FOR_DOG });
    if (cosmetic) r.findings.push({ level: GELB, kind: K_COSMETIC });
    if (pet === PET_NONE && !cosmetic) {
      if (!isNaN(p.salt) && p.salt >= 1.5) r.findings.push({ level: GELB, kind: K_SALT, value: p.salt });
      if (!isNaN(p.fat) && p.fat >= 25) r.findings.push({ level: GELB, kind: K_FAT, value: p.fat });
      if (!isNaN(p.sugars) && p.sugars >= 22.5) r.findings.push({ level: GELB, kind: K_SUGAR, value: p.sugars });
    }
    r.findings.sort(function (a, b) { return b.level - a.level; });

    var max = UNBEKANNT;
    for (i = 0; i < r.findings.length; i++) max = Math.max(max, r.findings[i].level);
    if (max === UNBEKANNT && (r.hasIngredients || forThis)) max = GRUEN;
    if (max === GRUEN && !r.hasIngredients && !forThis) max = UNBEKANNT;
    r.level = max;
    return r;
  }

  var ALCOHOL_CATS = ["en:alcoholic-beverages", "en:spirits", "en:distilled-spirits", "en:wines",
    "en:beers", "en:liqueurs", "en:ciders", "en:sparkling-wines", "en:aperitif"];

  function alcoholicCategory(p) {
    var alc = false;
    for (var i = 0; i < p.categoryTags.length; i++) {
      var c = p.categoryTags[i];
      if (c == null) continue;
      var t = c.toLowerCase();
      if (t.indexOf("non-alcoholic") >= 0 || t.indexOf("alcohol-free") >= 0 || t.indexOf("alkoholfrei") >= 0 || t.indexOf("without-alcohol") >= 0) return false;
      if (ALCOHOL_CATS.indexOf(t) >= 0) alc = true;
    }
    return alc;
  }

  var COSMETIC_NAMES = ["handcreme", "hautcreme", "koerpercreme", "gesichtscreme", "fusscreme", "tagescreme",
    "nachtcreme", "sonnencreme", "sonnenmilch", "sonnenschutz", "bodylotion", "body lotion", "koerperlotion", "lotion",
    "koerpermilch", "duschgel", "duschcreme", "duschoel", "shampoo", "haarspuelung", "spuelung", "haarkur", "haarspray",
    "deodorant", "deo ", "deospray", "zahnpasta", "zahncreme", "mundspuelung", "lippenbalsam", "lippenpflege", "make up",
    "makeup", "nagellack", "rasierschaum", "rasiergel", "aftershave", "parfum", "eau de toilette", "seife", "handseife",
    "fluessigseife", "babyoel", "massageoel", "wundschutzcreme", "pflegecreme", "pflegende", "hand cream", "body wash",
    "shower gel", "toothpaste", "crema mani", "crema corpo", "bagnoschiuma", "dentifricio"];
  var COSMETIC_HINTS = ["dermatologisch", "hautvertraeglichkeit", "zieht schnell ein", "eincremen",
    "auf die haut auftragen", "nur zur aeusserlichen anwendung", "aeusserlichen anwendung", "kosmetik", "hautpflege",
    "trockene haut", "for external use", "uso esterno", "cosmetico"];
  var INCI = ["aqua", "parfum", "phenoxyethanol", "cetearyl", "glyceryl stearate", "dimethicone",
    "sodium laureth", "sodium lauryl", "butyrospermum", "cocos nucifera", "prunus amygdalus", "helianthus annuus",
    "tocopheryl acetate", "caprylic", "cetyl alcohol", "stearyl alcohol", "ethylhexyl", "carbomer", "ci 77891",
    "cocamidopropyl", "peg-", "ceteareth", "isopropyl myristate", "paraffinum", "petrolatum", "methylparaben",
    "propylparaben", "benzyl alcohol", "ethylhexylglycerin", "sodium hydroxide", "polyquaternium", "decyl glucoside",
    "simmondsia", "olea europaea", "argania spinosa", "sorbitan", "panthenol", "allantoin"];

  function isCosmetic(name, text) {
    var n = " " + norm((name == null ? "" : name) + " " + (text == null ? "" : text)) + " ", i;
    for (i = 0; i < COSMETIC_NAMES.length; i++) if (n.indexOf(COSMETIC_NAMES[i]) >= 0) return true;
    for (i = 0; i < COSMETIC_HINTS.length; i++) if (n.indexOf(COSMETIC_HINTS[i]) >= 0) return true;
    var t = (text == null ? "" : text).toLowerCase(), hits = 0;
    for (i = 0; i < INCI.length; i++) if (t.indexOf(INCI[i]) >= 0) hits++;
    return hits >= 3;
  }

  function validTag(t) { return t != null && t.length > 3 && t.indexOf(" ") < 0 && t === t.toLowerCase(); }

  var SUGGESTION_MARKERS = ["ideal zu", "ideal für", "ideal fuer", "passt zu", "passt perfekt", "passt hervorragend",
    "lecker zu", "perfekt zu", "perfekt für", "schmeckt zu", "serviervorschlag", "zubereitungsempfehlung", "verwendungsempfehlung",
    "verwendungstipp", "zum verfeinern", "zum würzen von", "ideale per", "ottimo con", "perfetto con", "perfect with",
    "great with", "ideal with", "serving suggestion", "vielseitig einsetzbar", "einsetzbar z"];

  function stripSuggestions(t) {
    if (t == null) return null;
    var low = t.toLowerCase(), cut = t.length;
    for (var i = 0; i < SUGGESTION_MARKERS.length; i++) {
      var k = low.indexOf(SUGGESTION_MARKERS[i]);
      if (k >= 0 && k < cut) cut = k;
    }
    return cut < t.length ? t.substring(0, cut).trim() : t;
  }

  var SKIP_WORDS = ["zutaten", "ingredients", "ingredienti", "ingrédients", "zusammensetzung", "composition", "composizione"];

  function splitIngredients(text) {
    var out = [];
    if (text == null) return out;
    var t = text.replace(/_/g, " ").replace(/\*/g, " ").replace(/\n/g, ",");
    var seen = {}, order = [];
    var parts = t.split(/[,;:()\[\]{}•·]|\s[-–]\s|\.\s|\.$/);
    for (var i = 0; i < parts.length; i++) {
      var s = parts[i].trim().replace(/\s+/g, " ");
      while (s.length > 0 && s.charAt(s.length - 1) === ".") s = s.substring(0, s.length - 1).trim();
      var low = s.toLowerCase();
      if (low.length < 2) continue;
      if (s.replace(/[0-9.,%\s]/g, "").length === 0) continue;
      if (SKIP_WORDS.indexOf(low) >= 0) continue;
      if (!seen.hasOwnProperty(low)) { seen[low] = s; order.push(low); }
      if (order.length >= 80) break;
    }
    for (var j = 0; j < order.length; j++) out.push(seen[order[j]]);
    return out;
  }

  function components(p, animal) {
    if (isPlant(p)) return [];
    var parts, i;
    var disp = p.ingredientsDisplay != null ? p.ingredientsDisplay : (p.ingredientTexts.length === 0 ? null : p.ingredientTexts[0]);
    if (disp != null) {
      parts = splitIngredients(stripSuggestions(disp));
    } else {
      parts = [];
      for (i = 0; i < p.ingredientTags.length; i++) {
        var tag = p.ingredientTags[i];
        if (!validTag(tag)) continue;
        var s = tag.replace(/^[a-z]{2}:/, "").replace(/-/g, " ");
        if (s.length > 1 && parts.indexOf(s) < 0) parts.push(s);
      }
    }
    var out = [];
    for (i = 0; i < parts.length; i++) {
      var c = { text: parts[i], level: UNBEKANNT, entries: [] };
      var ms = Db.findIn(parts[i]);
      for (var j = 0; j < ms.length; j++) { c.entries.push(ms[j].entry); c.level = Math.max(c.level, ms[j].entry.level[animal]); }
      out.push(c);
    }
    return out;
  }

  // ------------------------------------------------------------ Packungstext aufräumen (wie Analyzer.cleanIngredientText)

  var START_MARKERS = ["zusammensetzung", "zutaten", "ingredients", "ingredienti", "composizione", "composition", "ingrédients"];
  var END_MARKERS = ["analytische bestandteile", "analytische inhaltsstoffe", "inhaltsstoffe:", "zusatzstoffe",
    "ernährungsphysiologische", "nährwert", "fütterungsempfehlung", "fütterungshinweis", "mindestens haltbar",
    "vor wärme geschützt", "hergestellt für", "analytical constituents", "additives", "nutrition", "feeding guide",
    "componenti analitici", "additivi", "valori nutrizionali", "da consumarsi"];
  var BOILERPLATE = ["gebrauchsanweisung", "anwendung", "deckel", "schutzfolie", "etikett", "ärztlicher",
    "aerztlicher", "kindern", "allergische reaktion", "verpackung", "entsorg", "nicht verschlucken", "augen", "hautkontakt",
    "sicherheitshinweis", "achtung", "gefahr", "hersteller", "vertrieb", "inhalt:", "nettofüllmenge", "made in", "www.",
    "p101", "p102", "p261", "p273", "p305", "p501", "instructions", "keep out of reach", "istruzioni", "tenere fuori"];
  var CONTAINS_RX = /(?:^|[.:!;]\s*)(?:enth(?:ä|a|ä)lt|contains|contiene|contient)(?![\p{L}\p{N}])\s*:?\s*([^.]+)/giu;

  function extractContains(t) {
    var b = [], m;
    CONTAINS_RX.lastIndex = 0;
    while ((m = CONTAINS_RX.exec(t)) !== null) { var part = m[1].trim(); if (part.length) b.push(part); }
    return b.length ? b.join(", ") : null;
  }

  function dropBoilerplate(t) {
    var sentences = t.split(/(?<=[.!])\s+/), b = [];
    for (var i = 0; i < sentences.length; i++) {
      var l = sentences[i].toLowerCase(), junk = false;
      for (var j = 0; j < BOILERPLATE.length; j++) if (l.indexOf(BOILERPLATE[j]) >= 0) { junk = true; break; }
      if (!junk) b.push(sentences[i]);
    }
    var r = b.join(" ").trim();
    return r.length ? r : t;
  }

  function looksLikePackagingText(t) {
    var low = t.toLowerCase(), i;
    for (i = 0; i < START_MARKERS.length; i++) if (low.indexOf(START_MARKERS[i] + ":") >= 0 || low.indexOf(START_MARKERS[i] + " :") >= 0) return true;
    for (i = 0; i < END_MARKERS.length; i++) if (low.indexOf(END_MARKERS[i]) >= 0) return true;
    CONTAINS_RX.lastIndex = 0;
    if (CONTAINS_RX.test(t)) return true;
    for (i = 0; i < BOILERPLATE.length; i++) if (low.indexOf(BOILERPLATE[i]) >= 0) return true;
    return /\p{L}-\s*\n\s*\p{Ll}/u.test(low);
  }

  function detectPetFromText(raw) {
    var n = " " + norm(raw) + " ";
    var pet = containsAny(n, PET_HINTS) || n.indexOf("futtermittel") >= 0 || containsAny(n, DOG_WORDS) || containsAny(n, CAT_WORDS);
    if (!pet) return -1;
    var d = hasWord(n, DOG_SPECIES) || containsAny(n, DOG_WORDS), k = hasWord(n, CAT_SPECIES) || containsAny(n, CAT_WORDS);
    if (d && !k) return PET_DOG;
    if (k && !d) return PET_CAT;
    return -1;
  }

  function cleanIngredientText(raw) {
    if (raw == null) return "";
    var t = raw.replace(/\r/g, "\n");
    t = t.replace(/(\p{L})-\s*\n\s*(\p{Ll})/gu, "$1$2");
    t = t.replace(/\s*\n\s*/g, " ").replace(/\s{2,}/g, " ").trim();
    t = t.replace(/\)\s*,\s*-\s*/g, "), ").replace(/,\s*-\s+/g, ", ");
    var low = t.toLowerCase(), start = -1, i;
    for (i = 0; i < START_MARKERS.length; i++) {
      var k = low.indexOf(START_MARKERS[i]);
      if (k >= 0 && (start < 0 || k < start)) start = k;
    }
    if (start >= 0) {
      var colon = t.indexOf(":", start);
      if (colon >= 0 && colon - start < 30) { t = t.substring(colon + 1); low = low.substring(colon + 1); }
    } else {
      var household = extractContains(t);
      if (household != null) return household;
      t = dropBoilerplate(t);
      low = t.toLowerCase();
    }
    var end = t.length;
    for (i = 0; i < END_MARKERS.length; i++) {
      var e = low.indexOf(END_MARKERS[i]);
      if (e > 0 && e < end) end = e;
    }
    var sug = stripSuggestions(t).length;
    if (sug < end) end = sug;
    var foot = t.indexOf(". *");
    if (foot > 0 && foot < end) end = foot;
    t = t.substring(0, end).trim();
    while (/[.,;]$/.test(t)) t = t.substring(0, t.length - 1).trim();
    return t;
  }

  function isInternalCode(code) {
    if (code == null || code.length === 0) return false;
    var c = code.charAt(0), n = code.length;
    if (n === 8) return c === "0" || c === "2";
    if (n === 12) return c === "2" || c === "4";
    if (n === 13) return c === "2" || code.indexOf("02") === 0 || code.indexOf("04") === 0;
    return false;
  }

  function fmt(d) {
    var s = (Math.round(d * 10) / 10).toFixed(1).replace(".", ",");
    return s.slice(-2) === ",0" ? s.substring(0, s.length - 2) : s;
  }

  // ------------------------------------------------------------ Open Food Facts

  var FIELDS = "code,product_name,product_name_de,product_name_it,product_name_en,generic_name,generic_name_de,"
    + "brands,ingredients_text,ingredients_text_de,ingredients_text_it,ingredients_text_en,ingredients_text_fr,"
    + "ingredients_tags,categories_tags,nutriments,image_front_small_url,image_front_url";

  function first(o, keys) {
    for (var i = 0; i < keys.length; i++) {
      var v = o[keys[i]];
      if (v != null && String(v).trim().length > 0) return String(v).trim();
    }
    return null;
  }

  function num(n, k) {
    if (!n.hasOwnProperty(k)) return NaN;
    var v = parseFloat(String(n[k]).replace(",", "."));
    return isNaN(v) ? NaN : v;
  }

  function parseProduct(o, lang) {
    var p = newProduct(), lc = LANG_CODES[lang];
    p.name = first(o, ["product_name_" + lc, "product_name", "product_name_de", "product_name_it", "product_name_en",
      "generic_name_" + lc, "generic_name"]);
    p.brand = first(o, ["brands"]);
    p.imageUrl = first(o, ["image_front_small_url", "image_front_url"]);
    var ing = ["ingredients_text_" + lc, "ingredients_text_de", "ingredients_text", "ingredients_text_it",
      "ingredients_text_en", "ingredients_text_fr"];
    for (var i = 0; i < ing.length; i++) {
      var v = o[ing[i]] != null ? String(o[ing[i]]).trim() : "";
      if (v.length > 0 && p.ingredientTexts.indexOf(v) < 0) {
        p.ingredientTexts.push(v);
        if (p.ingredientsDisplay == null) p.ingredientsDisplay = v;
      }
    }
    if (Array.isArray(o.ingredients_tags)) p.ingredientTags = o.ingredients_tags.map(String);
    if (Array.isArray(o.categories_tags)) p.categoryTags = o.categories_tags.map(String);
    if (o.nutriments && typeof o.nutriments === "object") {
      p.salt = num(o.nutriments, "salt_100g");
      p.fat = num(o.nutriments, "fat_100g");
      p.sugars = num(o.nutriments, "sugars_100g");
    }
    return p;
  }

  /**
   * Sucht zuerst in Open Food Facts, dann in Open Pet Food Facts (wie Data.lookup).
   * Ergebnis: Produkt, oder {notFound:true}; wirft bei Netzwerkfehler.
   */
  function lookup(code, lang) {
    var codes = [code];
    if (code.length === 12) codes.push("0" + code);
    if (code.length === 13 && code.charAt(0) === "0") codes.push(code.substring(1));
    var hosts = ["world.openfoodfacts.org", "world.openpetfoodfacts.org"];
    var tasks = [];
    for (var h = 0; h < hosts.length; h++) for (var c = 0; c < codes.length; c++) tasks.push({ h: h, url: "https://" + hosts[h] + "/api/v2/product/" + codes[c] + ".json?fields=" + FIELDS });
    var anyOk = false, lastErr = null;
    function next(i) {
      if (i >= tasks.length) {
        if (!anyOk && lastErr) return Promise.reject(lastErr);
        return Promise.resolve({ notFound: true });
      }
      var tk = tasks[i];
      var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timer = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
      return fetch(tk.url, { headers: { "Accept": "application/json" }, signal: ctl ? ctl.signal : undefined })
        .then(function (res) {
          if (timer) clearTimeout(timer);
          if (res.status === 404) { anyOk = true; return null; }
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json().then(function (o) {
            anyOk = true;
            if (o && o.status === 1 && o.product) {
              var p = parseProduct(o.product, lang);
              p.code = code;
              p.source = tk.h === 0 ? SRC_OFF : SRC_OPFF;
              return p;
            }
            return null;
          });
        }, function (err) { if (timer) clearTimeout(timer); throw err; })
        .then(function (p) { return p ? p : next(i + 1); }, function (err) { lastErr = err; return next(i + 1); });
    }
    return next(0);
  }

  var Analyzer = {
    K_ENTRY: K_ENTRY, K_DOGFOOD_FOR_CAT: K_DOGFOOD_FOR_CAT, K_CATFOOD_FOR_DOG: K_CATFOOD_FOR_DOG,
    K_SALT: K_SALT, K_FAT: K_FAT, K_SUGAR: K_SUGAR, K_COSMETIC: K_COSMETIC,
    PET_NONE: PET_NONE, PET_DOG: PET_DOG, PET_CAT: PET_CAT, PET_BOTH: PET_BOTH, PET_UNKNOWN_SPECIES: PET_UNKNOWN_SPECIES,
    SRC_OFF: SRC_OFF, SRC_OPFF: SRC_OPFF,
    newProduct: newProduct, analyze: analyze, components: components, petKind: petKind,
    splitIngredients: splitIngredients, stripSuggestions: stripSuggestions, isCosmetic: isCosmetic,
    isInternalCode: isInternalCode, fmt: fmt, parseProduct: parseProduct, lookup: lookup,
    isPlant: isPlant, cleanIngredientText: cleanIngredientText, looksLikePackagingText: looksLikePackagingText,
    detectPetFromText: detectPetFromText, search: searchOnline
  };

  /** Online-Suche nach Name/Marke (Suchdienst von Open Food Facts, erlaubt Abfragen aus dem Browser). */
  function searchOnline(query, lang) {
    var lc = LANG_CODES[lang];
    var url = "https://search.openfoodfacts.org/search?page_size=30&langs=" + lc + "&q=" + encodeURIComponent(query) + "&fields=" + FIELDS + ",product_name_" + lc + ",ingredients_text_" + lc;
    return fetch(url, { headers: { "Accept": "application/json" } }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (o) {
      var out = [], hits = o && Array.isArray(o.hits) ? o.hits : [];
      for (var i = 0; i < hits.length; i++) {
        var j = hits[i];
        if (Array.isArray(j.brands)) j.brands = j.brands.map(function (b) { return String(b).replace(/^[a-z]{2}:/, "").replace(/-/g, " "); }).join(", ");
        var p = parseProduct(j, lang);
        p.code = j.code ? String(j.code) : null;
        p.source = SRC_OFF;
        if (p.name != null || p.brand != null) out.push(p);
      }
      return out;
    });
  }

  global.Db = Db;
  global.Analyzer = Analyzer;
})(typeof window !== "undefined" ? window : this);
