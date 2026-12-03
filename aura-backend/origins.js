/* ============================================================
   WHO IS CALLING — a copy of the page is impossible to prevent (the HTML is public),
   but a copy is useless without this backend, and this backend refuses foreign
   origins. This module keeps the count so the owner can SEE copies instead of
   guessing: own sites, Anna, localhost, sandboxed `null`, and strangers.

   Pure functions; the server supplies the store.
   ============================================================ */
const OWN_HOSTS = [
  "sourabh7300.github.io",
  "aura-live-81185.web.app",
  "aura-live-81185.firebaseapp.com",
  "lucid-app-preview.web.app",
  "lucid-app-preview.firebaseapp.com",
  "ideaveda-live-app.web.app",
  "ideaveda-live-app.firebaseapp.com"
];
const ANNA = /^https:\/\/([a-z0-9-]+\.)*anna\.partners$/i;
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

function classify(origin) {
  const o = String(origin || "").trim();
  if (!o || o === "null") return "null";
  if (LOCAL.test(o)) return "local";
  if (ANNA.test(o)) return "anna";
  try {
    const u = new URL(o);
    /* only https counts as ours: a plain-http origin is never the published site */
    if (u.protocol !== "https:") return "foreign";
    if (OWN_HOSTS.indexOf(u.hostname.toLowerCase()) >= 0) return "own";
  } catch (e) {
    return "foreign";
  }
  return "foreign";
}

/* one bucket per hostname, capped so a flood of invented origins cannot grow memory */
function hostOf(origin) {
  const o = String(origin || "").trim();
  if (!o || o === "null") return "(sandboxed iframe)";
  try { return new URL(o).hostname.toLowerCase(); } catch (e) { return "(unparseable origin)"; }
}

function track(store, origin, now) {
  const s = store || new Map();
  const host = hostOf(origin);
  const kind = classify(origin);
  const rec = s.get(host) || { host: host, kind: kind, count: 0, first: now || Date.now(), last: now || Date.now() };
  rec.count++;
  rec.last = now || Date.now();
  rec.kind = kind;
  if (s.size < 500 || s.has(host)) s.set(host, rec);
  return s;
}

function summary(store, limit) {
  const rows = [];
  (store || new Map()).forEach(function (r) { rows.push({ host: r.host, kind: r.kind, count: r.count, first: r.first, last: r.last }); });
  rows.sort(function (a, b) { return b.count - a.count; });
  return rows.slice(0, limit || 20);
}

/* the line the control room shows: how many hosts are not ours */
function strangers(rows) {
  const out = { total: 0, own: 0, anna: 0, local: 0, null: 0, foreign: 0 };
  (rows || []).forEach(function (r) {
    out.total++;
    if (out[r.kind] === undefined) return;
    out[r.kind]++;
  });
  return out;
}

module.exports = { classify, hostOf, track, summary, strangers, OWN_HOSTS };
