/* ============================================================
   KEY BANK REPORT — which key is working, which is cooling, which is dead.

   The owner needs to know which key to replace without ever seeing key material.
   A slot number, its role, the last four characters and the cooldown is enough to
   match a key to the hosting dashboard, and useless to anyone else.

   Pure functions only: the caller passes the pool, the cooldown map and the stat
   map, so this file is testable without booting the server.
   ============================================================ */
const RETIRED_SECONDS = 20 * 60; /* a cooldown longer than this is a retirement */

function report(pool, opts) {
  const o = opts || {};
  const now = o.now || Date.now();
  const cool = o.cool || new Map();
  const stat = o.stat || new Map();
  const list = Array.isArray(pool) ? pool.filter(Boolean) : [];
  const reserved = list.length > 1;
  return list.map(function (k, i) {
    const until = Number(cool.get(k) || 0);
    const s = stat.get(k) || null;
    const coolIn = until > now ? Math.round((until - now) / 1000) : 0;
    let state = "ok";
    if (coolIn > RETIRED_SECONDS) state = "dead";
    else if (coolIn > 0) state = "cooling";
    else if (s && s.fail >= 9) state = "weak";
    return {
      slot: i + 1,
      role: reserved && i === list.length - 1 ? "reserved" : "public",
      tail: String(k).slice(-4),
      state: state,
      coolIn: coolIn,
      fails: s ? s.fail : 0,
      usedAgo: s && s.used ? Math.round((now - s.used) / 1000) : null
    };
  });
}

function summary(rows) {
  const out = { total: 0, ok: 0, weak: 0, cooling: 0, dead: 0 };
  (rows || []).forEach(function (r) {
    out.total++;
    if (out[r.state] === undefined) return;
    out[r.state]++;
  });
  return out;
}

/* the next key the pool should try: healthy first, then a weak one, then the key whose
   cooldown ends soonest — a cooling key is still worth one attempt, because the
   alternative is refusing to answer while a key is about to come back */
function best(rows) {
  const list = rows || [];
  const pick = function (state) {
    const found = list.filter(function (r) { return r.state === state; });
    return found.length ? found[0] : null;
  };
  const ok = pick("ok");
  if (ok) return ok;
  const weak = pick("weak");
  if (weak) return weak;
  const cooling = list.filter(function (r) { return r.state === "cooling" || r.state === "dead"; });
  if (!cooling.length) return null;
  const soonest = cooling.slice().sort(function (a, b) { return a.coolIn - b.coolIn; })[0];
  return soonest.state === "cooling" ? soonest : null;
}

module.exports = { report, summary, best, RETIRED_SECONDS };
