// Shared helpers for the slot link: format of the part after "#".
// Example: #v=1&d=30&e=20261210&s=20261203-1000.1030_20261204-0900
//   v = format version, d = duration in minutes, c = (old links only, ignored),
//   e = last valid day (YYYYMMDD), s = days "YYYYMMDD-HHMM.HHMM" joined by "_",
//   k = optional allowed chairs ("1", "2" or "12"); carried into the patient's message for the import,
//   c = optional channel: "wa" (WhatsApp → send button only) or "dm" (Instagram/Messenger/Viber → copy only).
// The part after "#" is never sent to the server by the browser.
(function () {
  var DAYS = ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"];

  function pad(n) { return String(n).padStart(2, "0"); }

  function ymdToDate(ymd) {
    return new Date(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8));
  }

  function dateToYmd(d) {
    return "" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
  }

  function formatDay(ymd) {
    var d = ymdToDate(ymd);
    return DAYS[d.getDay()] + ", " + pad(d.getDate()) + "." + pad(d.getMonth() + 1) + "." + d.getFullYear() + ".";
  }

  var DAYS_SHORT = ["Ned", "Pon", "Uto", "Sri", "Čet", "Pet", "Sub"];
  function formatDayShort(ymd) {
    var d = ymdToDate(ymd);
    return { wd: DAYS_SHORT[d.getDay()], date: pad(d.getDate()) + "." + pad(d.getMonth() + 1) + "." };
  }

  function formatTime(hhmm) { return hhmm.slice(0, 2) + ":" + hhmm.slice(2, 4); }

  function addMinutes(hhmm, mins) {
    var t = +hhmm.slice(0, 2) * 60 + +hhmm.slice(2, 4) + mins;
    return pad(Math.floor(t / 60) % 24) + pad(t % 60);
  }

  // Returns { duration, expiry, chairs, channel, days: [{ ymd, times: [hhmm] }] } or { error }.
  function decode(hash) {
    var p = new URLSearchParams((hash || "").replace(/^#/, ""));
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
    return { duration: duration, expiry: expiry, chairs: chairs, channel: channel, days: days };
  }

  function encode(o) {
    var s = o.days
      .filter(function (d) { return d.times.length; })
      .map(function (d) { return d.ymd + "-" + d.times.join("."); })
      .join("_");
    return "#v=1&d=" + o.duration + "&e=" + o.expiry + (o.chairs ? "&k=" + o.chairs : "") + (o.channel ? "&c=" + o.channel : "") + "&s=" + s;
  }

  window.Termini = {
    decode: decode, encode: encode, formatDay: formatDay, formatDayShort: formatDayShort, formatTime: formatTime,
    addMinutes: addMinutes, ymdToDate: ymdToDate, dateToYmd: dateToYmd, pad: pad
  };
})();
