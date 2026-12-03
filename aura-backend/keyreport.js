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

/* THE REAL SELECTION — server.js's pickKey calls this, so what the report shows and
   what the pool actually does can never drift apart.

   Healthiest first (failures weigh more than latency), and on a near tie the key used
   longest ago, so load spreads. A cooled key is skipped, which is what makes the next
   key take over the moment one is rate-limited. When the whole pool is cooling the
   answer is null: the caller has a reserve brain for exactly that case, and quietly
   retrying a cooling key would only delay it. */
function pick(pool, opts) {
  const o = opts || {};
  const now = o.now || Date.now();
  const cool = o.cool || new Map();
  const stat = o.stat || new Map();
  const list = (Array.isArray(pool) ? pool : []).filter(Boolean);
  const score = function (k) {
    const s = stat.get(k) || { fail: 0, ms: 900 };
    return (s.fail || 0) * 20000 + (s.ms || 900);
  };
  const used = function (k) { const s = stat.get(k) || {}; return s.used || 0; };
  const live = list.filter(function (k) { return !(Number(cool.get(k) || 0) > now); });
  if (live.length) {
    live.sort(function (a, b) {
      const d = score(a) - score(b);
      if (Math.abs(d) > 50) return d;
      return used(a) - used(b);
    });
    return live[0];
  }
  /* the maker may borrow a public key when the reserved one is cooling */
  const borrow = (o.borrow || []).filter(function (k) { return !(Number(cool.get(k) || 0) > now); });
  if (borrow.length) return borrow[0];
  return null;
}

module.exports = { report, summary, pick, RETIRED_SECONDS };
