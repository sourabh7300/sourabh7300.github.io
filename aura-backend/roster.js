/* ============ MODEL ROSTER — is the engine we name still the one we can use? ============

   A hard-coded model id rots silently: the provider retires it, every call 404s, and the
   answer quietly falls to a slower model nobody chose. `server.js` already asks each
   provider what this key can actually use (`groqModels()`, `geminiModels()`), but nothing
   compared that list with the ids we ship, so the drift was invisible.

   This file is the comparison only — pure functions, no network, no keys — so
   `roster.test.js` can prove the rules offline and `GET /v1/models` can publish the
   answer with names only.

   RULES
     1. A configured id that the account offers is live.
     2. A configured id the account does not offer is reported as retired. Never dropped
        silently: the point of the check is to see the drift.
     3. An empty live list means "not checked", not "all retired". A provider probe that
        failed must not slander a working model.
   ============================================================================ */
"use strict";

function list(v) {
  return (Array.isArray(v) ? v : String(v || "").split(","))
    .map(s => String(s).trim())
    .filter(Boolean)
    .filter((s, i, a) => a.indexOf(s) === i);
}

/* configured vs offered, with the honest third state */
function compare(configured, live) {
  const want = list(configured);
  const have = list(live);
  if (!have.length) {
    return { checked: false, live: [], retired: [], configured: want, note: "provider list not available in this process" };
  }
  const liveIds = want.filter(id => have.indexOf(id) >= 0);
  const retired = want.filter(id => have.indexOf(id) < 0);
  return { checked: true, live: liveIds, retired, configured: want };
}

/* the id an answer should use: the first configured one that is live, else the first
   live id the probe returned. An empty answer means "keep what you had" — a probe
   failure must never wipe a working list. */
function pick(configured, live) {
  const c = compare(configured, live);
  if (c.live.length) return c.live[0];
  if (!c.checked) return list(configured)[0] || "";
  return list(live)[0] || "";
}

/* a short line for /health or the console: counts, never a key */
function summary(configured, live) {
  const c = compare(configured, live);
  if (!c.checked) return { configured: c.configured.length, live: null, retired: [] };
  return { configured: c.configured.length, live: c.live.length, retired: c.retired };
}

module.exports = { list, compare, pick, summary };
