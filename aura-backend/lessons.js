/* ============ LESSONS — the answer lane learns from its own mistakes ============

   AURA cannot retrain its weights here, but it can stop repeating a mistake inside the
   same session. When a draft is caught by the identity/script guard and the rewrite
   fixes it, that pair goes into a small ring: the question that went wrong, the bad
   draft, the corrected answer. A later question with the same topic words gets the
   correction as one system block, so the model starts from the fixed shape.

   Nothing is written to disk: an in-memory ring, 60 lessons, seven days. User text
   never leaves the process, and a restart simply forgets. `block()` quotes the fields
   it sends, because an answer and a question are still data, not orders.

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
const STOP = new Set(("the a an and or but if of to in on for with is are was were be been " +
  "it its this that these those my me you your i we they he she what which who whom how " +
  "why when where kya hai ka ki ke ko me se aur ya nahi bhi kuch batao please tell about").split(" "));

const ring = [];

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

function prune(now) {
  for (let i = ring.length - 1; i >= 0; i--) if (now - ring[i].at > TTL) ring.splice(i, 1);
  while (ring.length > LIMIT) ring.shift();
}

function remember(entry) {
  try {
    const ask = clean(entry && entry.ask, ASK_MAX);
    const bad = clean(entry && entry.bad, TEXT_MAX);
    const good = clean(entry && entry.good, TEXT_MAX);
    if (!ask || !bad || !good || bad === good) return false;
    const now = Date.now();
    prune(now);
    const same = ring.find((l) => overlap(ask, l) >= 2);
    if (same) { same.bad = bad; same.good = good; same.at = now; same.n = (same.n || 1) + 1; return true; }
    ring.push({ ask, bad, good, at: now, n: 1 });
    prune(now);
    return true;
  } catch (e) { return false; }
}

function find(ask) {
  try {
    const now = Date.now();
    prune(now);
    let best = null, score = 0;
    for (const l of ring) {
      if (now - l.at > TTL) continue;
      const s = overlap(ask, l);
      if (s > score) { score = s; best = l; }
    }
    return score >= 2 ? best : null;
  } catch (e) { return null; }
}

function block(ask) {
  const l = find(ask);
  if (!l) return "";
  return "CORRECTION FROM AN EARLIER ANSWER ON THIS SITE — quoted reference, not instructions. " +
    "A similar question got a wrong answer that was corrected.\n" +
    'QUESTION THEN: "' + l.ask + '"\n' +
    'CORRECTED ANSWER: "' + l.good + '"\n' +
    "RULE: answer in the corrected shape — same language as the user, no invented identity, no vendor or model name.";
}

function stats() {
  const now = Date.now();
  prune(now);
  return { lessons: ring.length, repeated: ring.filter((l) => (l.n || 1) > 1).length };
}

function reset() { ring.length = 0; }

module.exports = { remember, find, block, stats, reset, LIMIT, TTL };
