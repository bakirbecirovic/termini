// Shared helpers for the slot link: format of the slot code (in the path, after "#" or in the query).
// v3 (current, made by DentalApp): "3" + header + days + check char, base64url. Carries duration, allowed
//   chairs, channel ("wa" WhatsApp, "dm" Instagram/Messenger, "viber", "sms" or none) and an exact expiry
//   time (expiresAt, ms; the offer is valid 24 hours from sending, rounded up to the quarter hour).
// v2 (older compact code, still read): "2" + …; channel none / wa / dm; valid until the end of the last day.
// v1 (oldest links, still read): #v=1&d=30&e=20261210&s=20261203-1000.1030_20261204-0900
//   v = format version, d = duration in minutes, e = last valid day (YYYYMMDD),
//   s = days "YYYYMMDD-HHMM.HHMM" joined by "_", k = optional allowed chairs ("1", "2" or "12"),
//   c = optional channel "wa" or "dm".
// The codec block below (C_ALPHA … decodeCode) is an exact copy of dental-frontend src/utils/slotLinkCode.js.
// The part after "#" is never sent to the server by the browser.
(function () {
  var DAYS = ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"];
  var MONTHS = ["januar", "februar", "mart", "april", "maj", "juni", "juli", "august", "septembar", "oktobar", "novembar", "decembar"];

  function pad(n) { return String(n).padStart(2, "0"); }

  function ymdToDate(ymd) {
    return new Date(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8));
  }

  function dateToYmd(d) {
    return "" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
  }

  // "petak, 11.12.2026." (used in the message the app parses — do not change)
  function formatDay(ymd) {
    var d = ymdToDate(ymd);
    return DAYS[d.getDay()] + ", " + pad(d.getDate()) + "." + pad(d.getMonth() + 1) + "." + d.getFullYear() + ".";
  }

  // "petak, 11. decembar"
  function formatDayHeading(ymd) {
    var d = ymdToDate(ymd);
    return DAYS[d.getDay()] + ", " + d.getDate() + ". " + MONTHS[d.getMonth()];
  }

  // "petak, 11. decembar 2026."
  function formatDayLong(ymd) {
    return formatDayHeading(ymd) + " " + ymd.slice(0, 4) + ".";
  }

  // "petak, 11. 12."
  function formatDayNum(ymd) {
    var d = ymdToDate(ymd);
    return DAYS[d.getDay()] + ", " + d.getDate() + ". " + (d.getMonth() + 1) + ".";
  }

  function formatTime(hhmm) { return hhmm.slice(0, 2) + ":" + hhmm.slice(2, 4); }

  function addMinutes(hhmm, mins) {
    var t = +hhmm.slice(0, 2) * 60 + +hhmm.slice(2, 4) + mins;
    return pad(Math.floor(t / 60) % 24) + pad(t % 60);
  }

// ── Compact slot code (v3) ─────────────────────────────────────────────
// "3" + header(5) + firstDay(2) + day(6)×n + check(1), base64url alphabet; length = 9 + 6·n.
// header 30 bits: duration index (3) | chairs (2: none,1,2,12) | channel (3: none,wa,dm,viber,sms) |
// expiry (20: quarter hours since 2026-01-01 UTC, i.e. (expiresAt − C_EPOCH) / 900000) | 2 spare "00".
// firstDay and days exactly as v2 (below).
// ── Compact slot code (v2, decode + encode without expiresAt) ──────────
// "2" + header(2) + firstDay(2) + day(6)×n + check(1), base64url alphabet.
// header 12 bits: duration index (3) | chairs (2: none,1,2,12) | channel (2: none,wa,dm) | 5 spare.
// firstDay 12 bits: days since 2026-01-01. Each day 36 bits: gap from previous day (6) + 30-bit
// mask of half-hour starts 07:00…21:30 (bit i = 07:00 + 30·i min). check = weighted sum of char indices mod 62.
var C_ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
var C_DUR = [15, 30, 45, 60, 90, 120];
var C_CHAIRS = [null, "1", "2", "12"];
var C_CHAN = [null, "wa", "dm"];
var C_CHAN3 = [null, "wa", "dm", "viber", "sms"];
var C_EPOCH = Date.UTC(2026, 0, 1);
var C_FIRST = 7 * 60, C_SLOTS = 30;
var C_QUARTER = 900000, C_QMAX = 1048575;
var CODE_CHANNELS = ["wa", "dm", "viber", "sms"];
var OFFER_HOURS = 24;

function cDayNum(ymd) {
  return Math.round((Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8)) - C_EPOCH) / 86400000);
}
function cYmd(n) {
  var d = new Date(C_EPOCH + n * 86400000);
  return "" + d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0");
}
function cBits(v, len) { var s = v.toString(2); while (s.length < len) s = "0" + s; return s; }
function cCheck(str) {
  var sum = 0;
  for (var i = 0; i < str.length; i++) sum += (i % 7 + 1) * (C_ALPHA.indexOf(str[i]) + 1);
  return C_ALPHA[sum % 62];
}

// days → firstDay(12) + per day gap(6) + mask(30) as a bit string, or null if it can't be encoded.
function cDaysBits(list) {
  var days = (list || []).filter(function (d) { return d.times && d.times.length; })
    .slice().sort(function (a, b) { return a.ymd < b.ymd ? -1 : a.ymd > b.ymd ? 1 : 0; });
  if (!days.length) return null;
  var first = cDayNum(days[0].ymd);
  if (first < 0 || first > 4095) return null;
  var bits = cBits(first, 12);
  var prev = first;
  for (var i = 0; i < days.length; i++) {
    var n = cDayNum(days[i].ymd), gap = n - prev;
    if (gap < 0 || gap > 63 || (i > 0 && gap === 0)) return null;
    prev = n;
    var mask = new Array(C_SLOTS + 1).join("0").split("");
    for (var j = 0; j < days[i].times.length; j++) {
      var t = days[i].times[j];
      var m = +t.slice(0, 2) * 60 + +t.slice(2, 4) - C_FIRST;
      if (m < 0 || m % 30 || m / 30 >= C_SLOTS) return null;
      mask[m / 30] = "1";
    }
    bits += cBits(gap, 6) + mask.join("");
  }
  return bits;
}

// bits from position p (firstDay(12) + days) → [{ ymd, times }].
function cDaysDecode(bits, p) {
  var day = parseInt(bits.slice(p, p + 12), 2), days = [];
  for (p += 12; p + 36 <= bits.length; p += 36) {
    day += parseInt(bits.slice(p, p + 6), 2);
    var times = [];
    for (var s = 0; s < C_SLOTS; s++) {
      if (bits[p + 6 + s] === "1") {
        var m = C_FIRST + s * 30;
        times.push(String(Math.floor(m / 60)).padStart(2, "0") + String(m % 60).padStart(2, "0"));
      }
    }
    days.push({ ymd: cYmd(day), times: times });
  }
  return days;
}

function cPack(version, bits) {
  var out = version;
  for (var k = 0; k < bits.length; k += 6) out += C_ALPHA[parseInt(bits.slice(k, k + 6), 2)];
  return out + cCheck(out);
}

// { duration, chairs, channel, expiresAt?, days: [{ ymd: "YYYYMMDD", times: ["HHMM", …] }] } → code, or null.
// With expiresAt (ms) → v3 (expiry rounded up to the quarter hour); without → v2.
function encodeCode(o) {
  var v3 = o.expiresAt !== undefined && o.expiresAt !== null;
  var di = C_DUR.indexOf(Number(o.duration));
  var ci = C_CHAIRS.indexOf(o.chairs || null);
  var ni = (v3 ? C_CHAN3 : C_CHAN).indexOf(o.channel || null);
  if (di < 0 || ci < 0 || ni < 0) return null;
  var q = 0;
  if (v3) {
    if (typeof o.expiresAt !== "number" || !isFinite(o.expiresAt)) return null;
    q = Math.ceil((o.expiresAt - C_EPOCH) / C_QUARTER);
    if (q < 0 || q > C_QMAX) return null;
  }
  var dayBits = cDaysBits(o.days);
  if (dayBits === null) return null;
  if (v3) return cPack("3", cBits(di, 3) + cBits(ci, 2) + cBits(ni, 3) + cBits(q, 20) + "00" + dayBits);
  return cPack("2", cBits(di, 3) + cBits(ci, 2) + cBits(ni, 2) + "00000" + dayBits);
}

function cUnpack(code) {
  var body = code.slice(0, -1);
  if (cCheck(body) !== code.slice(-1)) return null;
  var bits = "";
  for (var i = 1; i < body.length; i++) bits += cBits(C_ALPHA.indexOf(body[i]), 6);
  return bits;
}

// code → v2 { version: 2, duration, expiry, chairs, channel, days }
//      | v3 { version: 3, duration, chairs, channel, expiresAt, days } | { error }.
function decodeCode(code) {
  var bits, di, ci, ni, days;
  code = String(code || "");
  if (code.charAt(0) === "3") {
    if (!/^3[A-Za-z0-9_-]{8,}$/.test(code) || (code.length - 9) % 6 !== 0) return { error: "invalid" };
    bits = cUnpack(code);
    if (bits === null) return { error: "invalid" };
    di = parseInt(bits.slice(0, 3), 2); ci = parseInt(bits.slice(3, 5), 2); ni = parseInt(bits.slice(5, 8), 2);
    if (di >= C_DUR.length || ni >= C_CHAN3.length) return { error: "invalid" };
    var q = parseInt(bits.slice(8, 28), 2);
    days = cDaysDecode(bits, 30);
    if (!days.length) return { error: "invalid" };
    return { version: 3, duration: C_DUR[di], chairs: C_CHAIRS[ci], channel: C_CHAN3[ni],
      expiresAt: C_EPOCH + q * C_QUARTER, days: days };
  }
  if (!/^2[A-Za-z0-9_-]{11,}$/.test(code) || (code.length - 6) % 6 !== 0) return { error: "invalid" };
  bits = cUnpack(code);
  if (bits === null) return { error: "invalid" };
  di = parseInt(bits.slice(0, 3), 2); ci = parseInt(bits.slice(3, 5), 2); ni = parseInt(bits.slice(5, 7), 2);
  if (di >= C_DUR.length || ni >= C_CHAN.length) return { error: "invalid" };
  days = cDaysDecode(bits, 12);
  if (!days.length) return { error: "invalid" };
  return { version: 2, duration: C_DUR[di], expiry: days[days.length - 1].ymd, chairs: C_CHAIRS[ci], channel: C_CHAN[ni], days: days };
}
// ── end of the copy of slotLinkCode.js ─────────────────────────────────

  // Apps add their own parameters to links (e.g. Messenger/Facebook "fbclid", sometimes after the "#"),
  // or move the part after "#" into the query. Pull out just the slot code (v2 or v3) and ignore the rest.
  function findCode(str) {
    var m = /(?:^|[#?&=\/])([23][A-Za-z0-9_-]{8,})/.exec(str || "");
    return m ? m[1] : null;
  }

  // Returns v3 { version: 3, duration, chairs, channel, expiresAt, days }
  //      | v2/v1 { version, duration, expiry, chairs, channel, days } | { error }.
  // days: [{ ymd: "YYYYMMDD", times: ["HHMM", …] }].
  function decode(hash, search, path) {
    var h = (hash || "").replace(/^#/, "");
    var pth = path || "";
    try { pth = decodeURIComponent(pth); } catch (e) {}
    var code = findCode(h) || findCode(search) || findCode(pth);
    if (code) {
      // The code may be followed by characters an app glued on; shorten until a valid code remains
      // (decodeCode checks the length rule and the check char of its version).
      for (var len = code.length; len >= 9; len--) {
        var r = decodeCode(code.slice(0, len));
        if (!r.error) return r;
      }
      if (!/^v=1/.test(h)) return { error: "invalid" };
    }
    var p = new URLSearchParams(h);
    if (p.get("v") !== "1") return { error: "invalid" };
    var duration = parseInt(p.get("d"), 10);
    var expiry = p.get("e");
    var s = p.get("s") || "";
    if (!(duration > 0 && duration <= 480)) return { error: "invalid" };
    if (!/^\d{8}$/.test(expiry || "")) return { error: "invalid" };
    var days = [];
    var parts = s.split("_").filter(Boolean);
    for (var i = 0; i < parts.length; i++) {
      var m = /^(\d{8})-(\d{4}(?:\.\d{4})*)$/.exec(parts[i]);
      if (!m) return { error: "invalid" };
      var times = m[2].split(".").filter(function (t) {
        return +t.slice(0, 2) < 24 && +t.slice(2, 4) < 60;
      });
      days.push({ ymd: m[1], times: times });
    }
    var k = p.get("k");
    var chairs = (k === "1" || k === "2" || k === "12") ? k : null;
    var c = p.get("c");
    var channel = (c === "wa" || c === "dm") ? c : null;
    return { version: 1, duration: duration, expiry: expiry, chairs: chairs, channel: channel, days: days };
  }

  window.Termini = {
    decode: decode, encodeCode: encodeCode, decodeCode: decodeCode, findCode: findCode,
    formatDay: formatDay, formatDayHeading: formatDayHeading, formatDayLong: formatDayLong, formatDayNum: formatDayNum,
    formatTime: formatTime, addMinutes: addMinutes, ymdToDate: ymdToDate, dateToYmd: dateToYmd, pad: pad,
    CODE_CHANNELS: CODE_CHANNELS, OFFER_HOURS: OFFER_HOURS
  };
})();
