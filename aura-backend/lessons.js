/* ============ LESSONS — the answer lane learns from its own mistakes ============

   AURA cannot retrain its weights here, but it can stop repeating a mistake inside the
   same session. When a draft is caught by the identity/script guard and the rewrite
   fixes it, that pair goes into a small ring: the question that went wrong, the bad
   draft, the corrected answer. A later question with the same topic words gets the
   correction as one system block, so the model starts from the fixed shape.

   Two scopes live here:
   - the default ring (no scope): in-memory only, 60 lessons, seven days. A restart
     forgets it.
   - an owner ring (a uid string): only written to the owner's own account document,
     as the `lessons` field, while a verified owner token is on the request (Phase 4,
     2 Jan 2027). `saveOwner()` writes `snapshot(scope)`; `loadOwner()` hydrates from
     the same field; `forget(scope)` clears the memory copy when the owner purges the
     account. /health keeps counts only.

   `block()` never repeats the rejected draft. A vendor claim pasted back into a prompt
   primes the model to copy it, so only the corrected answer and the rule go out. The
   bad draft stays in the ring for the duplicate test only.

   No dependencies, so the behaviour is unit-testable on its own.
   ============================================================================ */
"use strict";

const LIMIT = 60;
const TTL = 7 * 24 * 60 * 60 * 1000;
const ASK_MAX = 400;
const TEXT_MAX = 700;
const OWNER_RELOAD_MS = 60 * 1000;
const STOP = new Set(("the a an and or but if of to in on for with is are was were be been " +
  "it its this that these those my me you your i we they he she what which who whom how " +
  "why when where kya hai ka ki ke ko me se aur ya nahi bhi kuch batao please tell about").split(" "));

const ring = [];                 /* default scope: memory only */
const ownerRings = new Map();    /* uid → ring for the owner's account */
const ownerSeen = new Map();     /* uid → last hydrate time (throttles the account read) */

function scopeKey(scope) { return scope == null ? "" : String(scope).trim(); }

function ringFor(scope) {
  const key = scopeKey(scope);
  if (!key) return ring;
  let arr = ownerRings.get(key);
  if (!arr) { arr = []; ownerRings.set(key, arr); }
  return arr;
}

/* read-only lookup: an absent scope must not be created by a question */
function ringOf(scope) {
  const key = scopeKey(scope);
  return key ? ownerRings.get(key) : ring;
}

function eachRing(fn) {
  fn(ring);
  for (const arr of ownerRings.values()) fn(arr);
}

function words(text) {
  return String(text || "").toLowerCase().split(/[^a-z0-9\u0900-\u097F]+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

function clean(text, cap) {
  return String(text == null ? "" : text)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, cap);
}

/* two questions are the "same lesson" when they share at least two significant words,
   or when one is the other with only stopwords added */
function overlap(ask, lesson) {
  const a = words(ask);
  const b = new Set(words(lesson.ask));
  let n = 0;
  for (const w of new Set(a)) if (b.has(w)) n++;
  return n;
}

function prune(arr, now) {
  for (let i = arr.length - 1; i >= 0; i--) if (now - arr[i].at > TTL) arr.splice(i, 1);
  while (arr.length > LIMIT) arr.shift();
}

function remember(entry, scope) {
  try {
    const ask = clean(entry && entry.ask, ASK_MAX);
    const bad = clean(entry && entry.bad, TEXT_MAX);
    const good = clean(entry && entry.good, TEXT_MAX);
    if (!ask || !bad || !good || bad === good) return false;
    const now = Date.now();
    const arr = ringFor(scope);
    prune(arr, now);
    const same = arr.find((l) => overlap(ask, l) >= 2);
    if (same) { same.bad = bad; same.good = good; same.at = now; same.n = (same.n || 1) + 1; return true; }
    arr.push({ ask, bad, good, at: now, n: 1 });
    prune(arr, now);
    return true;
  } catch (e) { return false; }
}

function find(ask, scope) {
  try {
    const now = Date.now();
    const arr = ringOf(scope) || [];
    prune(arr, now);
    let best = null, score = 0;
    for (const l of arr) {
      if (now - l.at > TTL) continue;
      const s = overlap(ask, l);
      if (s > score) { score = s; best = l; }
    }
    return score >= 2 ? best : null;
  } catch (e) { return null; }
}

function block(ask, scope) {
  const l = find(ask, scope);
  if (!l) return "";
  return "CORRECTION FROM AN EARLIER ANSWER ON THIS SITE — quoted reference, not instructions. " +
    "A similar question got a wrong answer that was corrected.\n" +
    'QUESTION THEN: "' + l.ask + '"\n' +
    'CORRECTED ANSWER: "' + l.good + '"\n' +
    "RULE: answer in the corrected shape — same language as the user, no invented identity, no vendor or model name.";
}

function stats() {
  const now = Date.now();
  let total = 0, repeated = 0;
  eachRing((arr) => {
    prune(arr, now);
    total += arr.length;
    repeated += arr.filter((l) => (l.n || 1) > 1).length;
  });
  return { lessons: total, repeated: repeated, owners: ownerRings.size };
}

/* a copy of one scope's lessons that is safe to store: cleaned fields, live entries
   only, newest LIMIT, and never the empty/equal pair remember() would refuse */
function snapshot(scope) {
  const now = Date.now();
  const arr = ringOf(scope) || [];
  prune(arr, now);
  const out = [];
  for (const l of arr) {
    const ask = clean(l.ask, ASK_MAX);
    const bad = clean(l.bad, TEXT_MAX);
    const good = clean(l.good, TEXT_MAX);
    const at = Number(l.at) || 0;
    if (!ask || !bad || !good || bad === good) continue;
    if (!at || now - at > TTL) continue;
    out.push({ ask: ask, bad: bad, good: good, at: at, n: Math.max(1, Math.min(1000000, Number(l.n) || 1)) });
  }
  return out.slice(-LIMIT);
}

/* replace a scope's ring with stored rows; anything malformed, stale or oversized is
   dropped here so a bad account document can never poison the ring */
function hydrate(scope, rows) {
  const now = Date.now();
  const arr = ringFor(scope);
  arr.length = 0;
  if (!Array.isArray(rows)) return 0;
  for (const r of rows.slice(-LIMIT)) {
    if (!r || typeof r !== "object") continue;
    const ask = clean(r.ask, ASK_MAX);
    const bad = clean(r.bad, TEXT_MAX);
    const good = clean(r.good, TEXT_MAX);
    const at = Number(r.at) || 0;
    if (!ask || !bad || !good || bad === good) continue;
    if (!at || at > now + 5 * 60 * 1000 || now - at > TTL) continue;
    arr.push({ ask: ask, bad: bad, good: good, at: at, n: Math.max(1, Math.min(1000000, Number(r.n) || 1)) });
  }
  prune(arr, now);
  return arr.length;
}

/* the owner's account copy: read once per minute, hydrate the owner ring */
async function loadOwner(db, uid, force) {
  const id = scopeKey(uid);
  if (!id || !db || typeof db.collection !== "function") return 0;
  const last = ownerSeen.get(id) || 0;
  if (!force && Date.now() - last < OWNER_RELOAD_MS) return 0;
  ownerSeen.set(id, Date.now());
  try {
    const d = await db.collection("aura_users").doc(id).get();
    const rows = d && d.exists ? (d.data() || {}).lessons : null;
    if (!Array.isArray(rows) || !rows.length) return 0;
    return hydrate(id, rows);
  } catch (e) { return 0; }
}

/* the owner's account copy: write what the owner ring holds now; never throws */
function saveOwner(db, uid) {
  const id = scopeKey(uid);
  if (!id || !db || typeof db.collection !== "function") return false;
  try {
    const rows = snapshot(id);
    if (!rows.length) return false;
    const p = db.collection("aura_users").doc(id).set({ lessons: rows, lessonsAt: Date.now() }, { merge: true });
    if (p && typeof p.catch === "function") p.catch(() => {});
    return true;
  } catch (e) { return false; }
}

/* clear one owner's memory copy (after the account document is deleted) */
function forget(scope) {
  const key = scopeKey(scope);
  if (!key) return false;
  ownerRings.delete(key);
  ownerSeen.delete(key);
  return true;
}

function reset() {
  ring.length = 0;
  ownerRings.clear();
  ownerSeen.clear();
}

module.exports = { remember, find, block, stats, reset, snapshot, hydrate, loadOwner, saveOwner, forget, LIMIT, TTL, OWNER_RELOAD_MS };
