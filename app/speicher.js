/*
 * Tier-Giftampel – Speicher der Web-App: alles nur im Browser dieses Geräts (IndexedDB).
 * Listen (Produkte, Rezepte, Tiere, Gefahrenstellen) und Fotos. Dazu Sicherung als Datei und Einlesen.
 */
(function (global) {
  "use strict";
  var DBNAME = "tier-giftampel", dbp = null, urls = {};

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      var rq = indexedDB.open(DBNAME, 1);
      rq.onupgradeneeded = function () {
        var db = rq.result;
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
        if (!db.objectStoreNames.contains("img")) db.createObjectStore("img");
      };
      rq.onsuccess = function () { resolve(rq.result); };
      rq.onerror = function () { reject(rq.error); };
    });
    return dbp;
  }

  function tx(store, mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(store, mode), s = t.objectStore(store), out;
        var rq = fn(s);
        if (rq) rq.onsuccess = function () { out = rq.result; };
        t.oncomplete = function () { resolve(out); };
        t.onerror = t.onabort = function () { reject(t.error); };
      });
    });
  }

  var Store = {};
  Store.get = function (k, def) { return tx("kv", "readonly", function (s) { return s.get(k); }).then(function (v) { return v === undefined ? def : v; }); };
  Store.set = function (k, v) { return tx("kv", "readwrite", function (s) { return s.put(v, k); }); };

  /** Liste laden/speichern (Einträge mit Feld id). */
  Store.list = function (k) { return Store.get(k, []).then(function (l) { return Array.isArray(l) ? l : []; }); };
  Store.upsert = function (k, item) {
    return Store.list(k).then(function (l) {
      l = l.filter(function (x) { return x.id !== item.id; });
      l.push(item);
      return Store.set(k, l);
    });
  };
  Store.remove = function (k, id) {
    return Store.list(k).then(function (l) {
      var gone = l.filter(function (x) { return x.id === id; });
      return Store.set(k, l.filter(function (x) { return x.id !== id; })).then(function () { return gone[0]; });
    });
  };

  // ---------------------------------------------------------------- Fotos

  /** Bild verkleinern (längste Seite höchstens max Punkte) und als JPEG liefern. Bildinfos (z. B. GPS) fallen dabei weg. */
  Store.shrink = function (file, max) {
    max = max || 1280;
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight, f = Math.min(1, max / Math.max(w, h));
        var c = document.createElement("canvas");
        c.width = Math.round(w * f); c.height = Math.round(h * f);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error("toBlob")); }, "image/jpeg", 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("img")); };
      img.src = url;
    });
  };
  Store.putImg = function (blob) {
    var id = (global.Fach ? Fach.uid() : String(Date.now()));
    return tx("img", "readwrite", function (s) { return s.put(blob, id); }).then(function () { return id; });
  };
  Store.img = function (id) { return tx("img", "readonly", function (s) { return s.get(id); }); };
  Store.imgURL = function (id) {
    if (!id) return Promise.resolve(null);
    if (urls[id]) return Promise.resolve(urls[id]);
    return Store.img(id).then(function (b) { if (!b) return null; urls[id] = URL.createObjectURL(b); return urls[id]; });
  };
  Store.delImg = function (id) {
    if (!id) return Promise.resolve();
    if (urls[id]) { URL.revokeObjectURL(urls[id]); delete urls[id]; }
    return tx("img", "readwrite", function (s) { return s.delete(id); });
  };
  /** Alle <img data-img="id"> im Bereich mit den gespeicherten Fotos füllen. */
  Store.fillImages = function (root) {
    (root || document).querySelectorAll("img[data-img]").forEach(function (el) {
      Store.imgURL(el.getAttribute("data-img")).then(function (u) { if (u) el.src = u; else el.remove(); });
    });
  };

  // ---------------------------------------------------------------- Sicherung

  var KEYS = ["produkte", "rezepte", "rezeptfotos", "tiere", "gefahren"];
  var LS = ["giftampel_kontakte", "giftampel_tier", "giftampel_sprache", "giftampel_land", "giftampel_plantnet"];

  function blobToDataURL(b) {
    return new Promise(function (resolve) { var r = new FileReader(); r.onload = function () { resolve(r.result); }; r.readAsDataURL(b); });
  }
  function dataURLToBlob(u) {
    var m = /^data:([^;]+);base64,(.*)$/.exec(u || "");
    if (!m) return null;
    var bin = atob(m[2]), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: m[1] });
  }
  function imgIds(data) {
    var ids = {};
    function add(x) { if (x) ids[x] = 1; }
    (data.produkte || []).forEach(function (p) { (p.photos || []).forEach(add); });
    (data.rezepte || []).forEach(function (r) { add(r.photo); });
    Object.keys(data.rezeptfotos || {}).forEach(function (k) { add(data.rezeptfotos[k]); });
    (data.tiere || []).forEach(function (t) { add(t.photo); });
    (data.gefahren || []).forEach(function (g) { add(g.photo); });
    return Object.keys(ids);
  }

  Store.exportAll = function () {
    var data = { format: "tier-giftampel-web", version: 1, created: new Date().toISOString(), local: {}, images: {} };
    return Promise.all(KEYS.map(function (k) { return Store.get(k, k === "rezeptfotos" ? {} : []).then(function (v) { data[k] = v; }); })).then(function () {
      // Der Pl@ntNet-Schlüssel gehört dem Nutzer und kommt nicht in die Datei
      LS.forEach(function (k) { if (k !== "giftampel_plantnet") { var v = localStorage.getItem(k); if (v != null) data.local[k] = v; } });
      return Promise.all(imgIds(data).map(function (id) {
        return Store.img(id).then(function (b) { return b ? blobToDataURL(b).then(function (u) { data.images[id] = u; }) : null; });
      }));
    }).then(function () { return data; });
  };

  /** Sicherung übernehmen: vorhandene Einträge bleiben, gleiche (gleiche id) werden ersetzt. */
  Store.importAll = function (data) {
    if (!data || data.format !== "tier-giftampel-web") return Promise.reject(new Error("invalid"));
    var count = { produkte: 0, rezepte: 0, tiere: 0, gefahren: 0 };
    var jobs = Object.keys(data.images || {}).map(function (id) {
      var b = dataURLToBlob(data.images[id]);
      return b ? tx("img", "readwrite", function (s) { return s.put(b, id); }) : null;
    });
    return Promise.all(jobs).then(function () {
      return Promise.all(["produkte", "rezepte", "tiere", "gefahren"].map(function (k) {
        var inc = Array.isArray(data[k]) ? data[k] : [];
        return Store.list(k).then(function (mine) {
          inc.forEach(function (x) { if (x && x.id) { mine = mine.filter(function (m) { return m.id !== x.id; }); mine.push(x); count[k]++; } });
          return Store.set(k, mine);
        });
      }));
    }).then(function () {
      return Store.get("rezeptfotos", {}).then(function (f) {
        var inc = data.rezeptfotos || {};
        Object.keys(inc).forEach(function (k) { f[k] = inc[k]; });
        return Store.set("rezeptfotos", f);
      });
    }).then(function () {
      var loc = data.local || {};
      Object.keys(loc).forEach(function (k) { if (LS.indexOf(k) >= 0 && k !== "giftampel_sprache" && k !== "giftampel_plantnet") localStorage.setItem(k, loc[k]); });
      return count;
    });
  };

  /** Den Browser bitten, die Daten nicht von selbst zu löschen. */
  Store.persist = function () {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* egal */ }
  };

  global.Store = Store;
})(window);
