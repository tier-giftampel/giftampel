/*
 * Tier-Giftampel – Strichcode-Leser für die Web-App (EAN-13, UPC-A, EAN-8).
 * Eigener Leser ohne fremde Bibliothek: Safari auf dem iPhone kennt keinen eingebauten.
 * Wo der Browser einen eingebauten Leser hat (BarcodeDetector, z. B. Chrome auf Android), wird der zuerst benutzt.
 */
(function (global) {
  "use strict";

  // Breiten (in Modulen) der Ziffern: L-Code (Raum, Strich, Raum, Strich). R-Code hat dieselben Breiten (Strich zuerst).
  var L = ["3211", "2221", "2122", "1411", "1132", "1231", "1114", "1312", "1213", "3112"];
  var G = L.map(function (s) { return s.split("").reverse().join(""); });
  var PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
  var LW = L.map(function (s) { return s.split("").map(Number); });
  var GW = G.map(function (s) { return s.split("").map(Number); });

  /** Beste Ziffer für 4 Laufbreiten; liefert {d, g, err} (g = gerade Parität). */
  function matchDigit(r, i, allowG) {
    var sum = r[i] + r[i + 1] + r[i + 2] + r[i + 3];
    if (sum <= 0) return null;
    var u = sum / 7, best = null;
    for (var pass = 0; pass < (allowG ? 2 : 1); pass++) {
      var tab = pass === 0 ? LW : GW;
      for (var d = 0; d < 10; d++) {
        var w = tab[d], err = 0;
        for (var k = 0; k < 4; k++) { var x = r[i + k] / u - w[k]; err += x * x; }
        if (!best || err < best.err) best = { d: d, g: pass === 1, err: err };
      }
    }
    return best && best.err < 1.4 ? best : null;
  }

  function guardOk(r, i, n, unit) {
    for (var k = 0; k < n; k++) { var q = r[i + k] / unit; if (q < 0.5 || q > 1.6) return false; }
    return true;
  }

  function eanCheck(digits) {
    var s = 0, n = digits.length;
    for (var i = 0; i < n - 1; i++) s += digits[n - 2 - i] * (i % 2 === 0 ? 3 : 1);
    return (10 - (s % 10)) % 10 === digits[n - 1];
  }

  /**
   * Liest ab Lauf i (ein Strich) einen EAN mit n Ziffern pro Hälfte (6 = EAN-13, 4 = EAN-8).
   * Liefert die Ziffern beider Hälften mit Parität, oder null. Prüft Rand-, Mittel- und Endzeichen.
   */
  function readHalves(r, i, n) {
    var need = 3 + 4 * n + 5 + 4 * n + 3;
    if (i + need > r.length) return null;
    var unit = (r[i] + r[i + 1] + r[i + 2]) / 3;
    if (!guardOk(r, i, 3, unit)) return null;
    if (i > 0 && r[i - 1] < unit * 3) return null;        // Ruhezone davor
    var a = [], b = [], p = i + 3, k, m;
    for (k = 0; k < n; k++, p += 4) { m = matchDigit(r, p, true); if (!m) return null; a.push(m); }
    var u2 = (r[p] + r[p + 1] + r[p + 2] + r[p + 3] + r[p + 4]) / 5;
    if (!guardOk(r, p, 5, u2)) return null;
    p += 5;
    for (k = 0; k < n; k++, p += 4) { m = matchDigit(r, p, true); if (!m) return null; b.push(m); }
    var u3 = (r[p] + r[p + 1] + r[p + 2]) / 3;
    if (!guardOk(r, p, 3, u3)) return null;
    if (p + 3 < r.length && r[p + 3] < u3 * 3) return null; // Ruhezone danach
    return { a: a, b: b };
  }

  function allG(list, g) { for (var i = 0; i < list.length; i++) if (list[i].g !== g) return false; return true; }

  /**
   * Bringt die gelesenen Hälften in die richtige Reihenfolge.
   * Richtig herum: rechte Hälfte nur L-Breiten. Auf dem Kopf: erste Hälfte nur G-Breiten,
   * dann sind beide Hälften getauscht, rückwärts und die Parität links umgedreht.
   */
  function orient(h) {
    var left, right;
    if (allG(h.b, false)) { left = h.a; right = h.b; }
    else if (allG(h.a, true)) {
      right = h.a.slice().reverse();
      left = h.b.slice().reverse().map(function (m) { return { d: m.d, g: !m.g }; });
    } else return null;
    return { left: left, right: right };
  }

  /** Versucht ab Lauf i (muss ein Strich sein) ein EAN-13 / UPC-A zu lesen. */
  function tryEan13(r, i) {
    var h = readHalves(r, i, 6);
    if (!h) return null;
    var o = orient(h);
    if (!o) return null;
    var par = o.left.map(function (m) { return m.g ? "G" : "L"; }).join("");
    var fd = PARITY.indexOf(par);
    if (fd < 0) return null;
    var digits = [fd].concat(o.left.map(function (m) { return m.d; }), o.right.map(function (m) { return m.d; }));
    return eanCheck(digits) ? digits.join("") : null;
  }

  /** EAN-8: links nur L-Codes. */
  function tryEan8(r, i) {
    var h = readHalves(r, i, 4);
    if (!h) return null;
    var o = orient(h);
    if (!o || !allG(o.left, false)) return null;
    var digits = o.left.map(function (m) { return m.d; }).concat(o.right.map(function (m) { return m.d; }));
    return eanCheck(digits) ? digits.join("") : null;
  }

  /** Läufe (Strich/Raum-Breiten) aus einer Graustufen-Zeile; firstDark = ob runs[0] ein Strich ist. */
  function runsOf(row, thr) {
    var runs = [], n = row.length, dark = row[0] < thr[0], len = 0;
    var firstDark = dark;
    for (var x = 0; x < n; x++) {
      var d = row[x] < thr[x];
      if (d === dark) len++;
      else { runs.push(len); len = 1; dark = d; }
    }
    runs.push(len);
    return { runs: runs, firstDark: firstDark };
  }

  function decodeRuns(runs, firstDark) {
    // Striche liegen auf geraden bzw. ungeraden Positionen
    for (var i = firstDark ? 0 : 1; i < runs.length; i += 2) {
      var c = tryEan13(runs, i) || tryEan8(runs, i);
      if (c) return c;
    }
    return null;
  }

  function decodeRow(row) {
    var n = row.length, x;
    // geglättet
    var sm = new Float32Array(n);
    for (x = 0; x < n; x++) sm[x] = (row[Math.max(0, x - 1)] + 2 * row[x] + row[Math.min(n - 1, x + 1)]) / 4;
    // Schwelle 1: gleitender Mittelwert (gegen ungleichmäßiges Licht)
    var win = Math.max(16, Math.round(n / 12)), pre = new Float64Array(n + 1);
    for (x = 0; x < n; x++) pre[x + 1] = pre[x] + sm[x];
    var t1 = new Float32Array(n), t2 = new Float32Array(n);
    var mn = 255, mx = 0;
    for (x = Math.floor(n * 0.1); x < n * 0.9; x++) { if (sm[x] < mn) mn = sm[x]; if (sm[x] > mx) mx = sm[x]; }
    if (mx - mn < 40) return null;                        // kein Kontrast
    var mid = (mn + mx) / 2;
    for (x = 0; x < n; x++) {
      var a = Math.max(0, x - win), b = Math.min(n, x + win + 1);
      t1[x] = (pre[b] - pre[a]) / (b - a) - 2;
      t2[x] = mid;
    }
    var tries = [t1, t2];
    for (var t = 0; t < tries.length; t++) {
      var ro = runsOf(sm, tries[t]);
      var c = decodeRuns(ro.runs, ro.firstDark);
      if (c) return c;
    }
    return null;
  }

  /** Sucht einen Strichcode in einem Bild (ImageData), quer über mehrere Zeilen. */
  function decodeImage(img) {
    var w = img.width, h = img.height, d = img.data;
    var row = new Float32Array(w), found = {}, best = null;
    var lines = 24;
    for (var li = 0; li < lines; li++) {
      var y = Math.round(h * (0.2 + 0.6 * li / (lines - 1)));
      var o = y * w * 4;
      for (var x = 0; x < w; x++, o += 4) row[x] = 0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2];
      var c = decodeRow(row);
      if (c) {
        found[c] = (found[c] || 0) + 1;
        if (found[c] >= 2) return c;                     // zweimal gleich gelesen = sicher
        if (!best) best = c;
      }
    }
    return best ? { maybe: best } : null;
  }

  // ------------------------------------------------------------ Kamera

  function Scanner(video, onCode) {
    this.video = video;
    this.onCode = onCode;
    this.stream = null;
    this.timer = null;
    this.canvas = document.createElement("canvas");
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    this.last = null; this.lastCount = 0;
    this.detector = null;
    this.track = null;
  }

  Scanner.prototype.start = function () {
    var self = this;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error("nocam"));
    var p = Promise.resolve();
    if ("BarcodeDetector" in global) {
      p = global.BarcodeDetector.getSupportedFormats().then(function (f) {
        var want = ["ean_13", "ean_8", "upc_a", "upc_e"].filter(function (x) { return f.indexOf(x) >= 0; });
        if (want.length) self.detector = new global.BarcodeDetector({ formats: want });
      }).catch(function () {});
    }
    return p.then(function () {
      return navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }
      });
    }).then(function (stream) {
      self.stream = stream;
      self.track = stream.getVideoTracks()[0];
      self.video.srcObject = stream;
      self.video.setAttribute("playsinline", "");
      self.video.muted = true;
      return self.video.play();
    }).then(function () {
      // Autofokus, falls einstellbar
      try {
        var caps = self.track.getCapabilities ? self.track.getCapabilities() : {};
        if (caps.focusMode && caps.focusMode.indexOf("continuous") >= 0) self.track.applyConstraints({ advanced: [{ focusMode: "continuous" }] });
      } catch (e) { /* egal */ }
      self.loop();
    });
  };

  Scanner.prototype.hasTorch = function () {
    try { var c = this.track && this.track.getCapabilities ? this.track.getCapabilities() : {}; return !!c.torch; } catch (e) { return false; }
  };

  Scanner.prototype.torch = function (on) {
    if (!this.track) return Promise.resolve();
    return this.track.applyConstraints({ advanced: [{ torch: !!on }] });
  };

  Scanner.prototype.loop = function () {
    var self = this;
    if (!self.stream) return;
    self.timer = setTimeout(function () {
      self.scanOnce().then(function (code) {
        if (!self.stream) return;
        if (code) { self.stop(); self.onCode(code); }
        else self.loop();
      }, function () { self.loop(); });
    }, 90);
  };

  Scanner.prototype.scanOnce = function () {
    var self = this, v = self.video;
    if (!v.videoWidth) return Promise.resolve(null);
    if (self.detector) {
      return self.detector.detect(v).then(function (list) {
        for (var i = 0; i < list.length; i++) {
          var raw = String(list[i].rawValue || "").replace(/\D/g, "");
          if (raw.length === 8 || raw.length === 12 || raw.length === 13) return raw;
        }
        return self.ownDecode();
      }, function () { return self.ownDecode(); });
    }
    return Promise.resolve(self.ownDecode());
  };

  Scanner.prototype.ownDecode = function () {
    var v = this.video, vw = v.videoWidth, vh = v.videoHeight;
    // mittlerer Ausschnitt (wie der Rahmen auf dem Bildschirm), höchstens 1280 Punkte breit
    var cw = vw * 0.9, ch = vh * 0.5, sx = (vw - cw) / 2, sy = (vh - ch) / 2;
    var scale = Math.min(1, 1280 / cw);
    var w = Math.round(cw * scale), h = Math.round(ch * scale);
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.ctx.drawImage(v, sx, sy, cw, ch, 0, 0, w, h);
    var res = decodeImage(this.ctx.getImageData(0, 0, w, h));
    if (!res) return null;
    if (typeof res === "string") return res;
    // nur einmal gelesen: erst beim zweiten gleichen Bild annehmen
    if (res.maybe === this.last) { this.lastCount++; if (this.lastCount >= 1) return res.maybe; }
    else { this.last = res.maybe; this.lastCount = 0; }
    return null;
  };

  Scanner.prototype.stop = function () {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.stream) this.stream.getTracks().forEach(function (t) { t.stop(); });
    this.stream = null;
    this.track = null;
    try { this.video.srcObject = null; } catch (e) { /* egal */ }
  };

  global.Scanner = Scanner;
  global.ScannerTest = { decodeImage: decodeImage, decodeRow: decodeRow, eanCheck: eanCheck };
})(window);
