/* The Copper Spoon — shared transport.
   One channel carries both directions: a guest's request goes up, front of house's
   answer comes down. The guest page and the pass board read the same stream, so
   there is no second copy of the truth to drift. */
(function (global) {
  "use strict";

  var CHANNEL = "cs-pass-pud4mqbxb3d4mu139n5p3bbimbyh";
  var TOPIC = "https://ntfy.envs.net/" + CHANNEL;

  function publish(event) {
    return fetch(TOPIC, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify(event)
    }).then(function (r) {
      if (!r.ok) throw new Error("pass " + r.status);
      return true;
    });
  }

  /* Replay whatever is still on the channel, then stay open for new traffic. */
  function subscribe(onEvent) {
    var es = new EventSource(TOPIC + "/sse?since=all");
    es.onmessage = function (m) {
      var envelope, payload;
      try { envelope = JSON.parse(m.data); } catch (e) { return; }
      if (!envelope || !envelope.message) return;
      try { payload = JSON.parse(envelope.message); } catch (e) { return; }
      if (!payload || !payload.t) return;
      payload.at = payload.at || envelope.time * 1000;
      onEvent(payload);
    };
    return es;
  }

  /* Nothing a stranger types reaches the relay in full. The board only has to
     prove that a request arrived, so the number travels as its last three. */
  function maskPhone(raw) {
    var d = String(raw == null ? "" : raw).replace(/\D/g, "");
    return d.length >= 3 ? "sample \u00b7\u00b7\u00b7" + d.slice(-3) : "sample";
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

  global.CS = { publish: publish, subscribe: subscribe, ref: ref, clock: clock, maskPhone: maskPhone, CHANNEL: CHANNEL };
})(window);
