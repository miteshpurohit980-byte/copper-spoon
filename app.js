/* The Copper Spoon — shared transport.
   One channel carries both directions: a guest's request goes up, front of house's
   answer comes down. The guest page and the pass board read the same stream, so
   there is no second copy of the truth to drift.
   Each browser gets its own private channel, so a board only ever shows this demo's
   requests; another device joins it through a link the board prints (?s=code). */
(function (global) {
  "use strict";

  var RELAY = "https://ntfy.envs.net/";

  function randomCode() {
    var a = "abcdefghijkmnpqrstuvwxyz23456789", s = "", r = new Uint8Array(24);
    (global.crypto || global.msCrypto).getRandomValues(r);
    for (var i = 0; i < r.length; i++) s += a[r[i] % a.length];
    return s;
  }

  function channelCode() {
    var m = /[?&]s=([a-z0-9]{16,40})(?:&|$)/.exec(global.location.search);
    var code = m ? m[1] : null;
    try {
      if (code) localStorage.setItem("cs-channel", code);
      else code = localStorage.getItem("cs-channel");
      if (!code) { code = randomCode(); localStorage.setItem("cs-channel", code); }
    } catch (e) { code = code || randomCode(); }
    return code;
  }

  var CODE = channelCode();
  var CHANNEL = "cs-pass-" + CODE;
  var TOPIC = RELAY + CHANNEL;
  /* the fallback: tabs of the same browser hear each other even when the relay is down */
  var local = ("BroadcastChannel" in global) ? new BroadcastChannel(CHANNEL) : null;

  /* the floor plan: table number is the index + 1 */
  var SEATS = [2, 2, 2, 2, 2, 2, 2, 2, 4, 4, 4, 6, 6, 6];
  var STATUSES = { requested: 1, held: 1, confirmed: 1, declined: 1, "void": 1 };

  /* Nothing a stranger types reaches the relay in full. The board only has to
     prove that a request arrived, so the number travels as its last three. */
  function maskPhone(raw) {
    var d = String(raw == null ? "" : raw).replace(/\D/g, "");
    return d.length >= 3 ? "sample \u00b7\u00b7\u00b7" + d.slice(-3) : "sample";
  }

  function text(s, max) { return String(s == null ? "" : s).replace(/[\u0000-\u001f]/g, " ").slice(0, max); }
  function int(v, lo, hi) { v = parseInt(v, 10); return v >= lo && v <= hi ? v : null; }

  /* Everything off the channel is untrusted: keep only well-formed fields, as numbers where they are numbers. */
  function clean(p) {
    if (!p || typeof p !== "object" || !/^CS-[A-Z0-9]{4}$/.test(p.id)) return null;
    var at = +p.at || Date.now();
    if (p.t === "request") {
      var covers = int(p.covers, 1, 20);
      if (!covers || !/^\d{4}-\d{2}-\d{2}$/.test(p.date) || !/^\d{1,2}:\d{2}$/.test(p.time)) return null;
      var phone = /^sample( \u00b7\u00b7\u00b7\d{3})?$/.test(p.phone) ? p.phone : maskPhone(p.phone);
      return { t: "request", id: p.id, covers: covers, date: p.date, night: text(p.night, 40), time: p.time,
               sitting: p.sitting === "Late sitting" ? "Late sitting" : "Early sitting",
               name: text(p.name, 60), phone: phone, note: text(p.note, 240), at: at };
    }
    if (p.t === "status" && STATUSES[p.status]) {
      return { t: "status", id: p.id, status: p.status, table: int(p.table, 1, SEATS.length), note: text(p.note, 240), at: at };
    }
    return null;
  }

  /* Resolves "relay" when the relay took it, "local" when only this browser's other tabs did. */
  function publish(event) {
    if (local) { try { local.postMessage(JSON.stringify(event)); } catch (e) {} }
    return fetch(TOPIC, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify(event)
    }).then(function (r) {
      if (!r.ok) throw new Error("pass " + r.status);
      return "relay";
    }).catch(function (err) {
      if (local) return "local";
      throw err;
    });
  }

  /* Replay whatever is still on this demo's channel, then stay open for new traffic. */
  function subscribe(onEvent) {
    function take(raw, time) {
      var payload;
      try { payload = JSON.parse(raw); } catch (e) { return; }
      if (payload && !payload.at && time) payload.at = time * 1000;
      payload = clean(payload);
      if (payload) onEvent(payload);
    }
    if (local) local.addEventListener("message", function (m) { take(m.data); });
    var es = new EventSource(TOPIC + "/sse?since=all");
    es.onmessage = function (m) {
      var envelope;
      try { envelope = JSON.parse(m.data); } catch (e) { return; }
      if (envelope && envelope.message) take(envelope.message, envelope.time);
    };
    return es;
  }

  /* Every request on the channel with its latest status, keyed by id. */
  function ledger(onChange) {
    var all = {};
    var es = subscribe(function (ev) {
      if (ev.t === "request") {
        if (all[ev.id]) return;
        all[ev.id] = { req: ev, status: "requested", table: null, note: "" };
      } else {
        var r = all[ev.id];
        if (!r) return;
        if (ev.status === "void") delete all[ev.id];
        else { r.status = ev.status; r.table = ev.table || (ev.status === "confirmed" ? r.table : null); r.note = ev.note; }
      }
      onChange(all);
    });
    return es;
  }

  /* London's date and minutes past midnight, whatever the visitor's own clock says. */
  function london(ms) {
    var p = {};
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(ms == null ? Date.now() : ms))
      .forEach(function (x) { p[x.type] = x.value; });
    return { date: p.year + "-" + p.month + "-" + p.day, mins: (+p.hour % 24) * 60 + +p.minute };
  }

  function ref(prefix) {
    var alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = "";
    for (var i = 0; i < 4; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
    return prefix + "-" + s;
  }

  function clock(ms) {
    var d = new Date(ms);
    var h = d.getHours(), m = d.getMinutes();
    var ap = h >= 12 ? "pm" : "am";
    h = h % 12 || 12;
    return h + ":" + (m < 10 ? "0" + m : m) + " " + ap;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  global.CS = { publish: publish, subscribe: subscribe, ledger: ledger, clean: clean, london: london, ref: ref,
    clock: clock, maskPhone: maskPhone, esc: esc, SEATS: SEATS, CODE: CODE, CHANNEL: CHANNEL };
})(window);
