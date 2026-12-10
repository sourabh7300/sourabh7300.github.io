/* ============ AURA CAPABILITIES — what works right now, from real signals ============

   "Why did that not work?" was answerable only by opening devtools or reading /health
   by hand. This file turns the signals the server already has into one honest list:
   each capability is live or off, and when it is off it names the variable that is
   missing. No key value, no user text — counts and names only.

   A capability is never live because it was promised. `on` must be true from a real
   signal. An unknown or absent signal reads as off, not as live: a ledger that lies
   is worse than no ledger.
   ============================================================================ */
"use strict";

const CAPS = Object.freeze([
  {
    id: "answer",
    label: "Answer a question",
    where: "server.js",
    need: "a model key (GEMINI_API_KEY or a bank key)",
    on: (s) => Number(s.keysLive) > 0 || s.reserve === true || s.nimKey === true
  },
  {
    id: "vision",
    label: "Read a page or a photo from the camera",
    where: "server.js",
    need: "GEMINI_API_KEY",
    on: (s) => s.vision === true
  },
  {
    id: "search",
    label: "Search the live web",
    where: "server.js",
    need: "TAVILY_KEY or another search key",
    on: (s) => {
      const p = String(s.search || "").toLowerCase().trim();
      return !!p && !/^(off|none|missing|no|disabled)$/.test(p);
    }
  },
  {
    id: "code",
    label: "Send a code question to its own lane",
    where: "server.js",
    need: "CODE_KEY",
    on: (s) => s.codeLane === true
  },
  {
    id: "accounts",
    label: "Keep an account's saved data",
    where: "server.js",
    need: "a Firebase service account (FB_PROJECT + credentials)",
    on: (s) => String(s.accounts || "") === "online"
  },
  {
    id: "push",
    label: "Push a reminder to a closed tab",
    where: "server.js",
    need: "VAPID_PUBLIC and VAPID_PRIVATE",
    on: (s) => String(s.push || "") === "ready"
  },
  {
    id: "memory",
    label: "Keep a lesson from a corrected answer",
    where: "lessons.js",
    need: "nothing — it lives in this process for seven days",
    /* no count means the ring is not loaded in this process: off, not "probably fine" */
    on: (s) => Number.isFinite(Number(s.lessons)) && s.lessons !== null && s.lessons !== ""
  }
].map(Object.freeze));

/* a short line under a row; counts only, never a value that identifies a key */
function detail(id, s) {
  try {
    if (id === "memory") {
      if (!Number.isFinite(Number(s.lessons)) || s.lessons === null || s.lessons === "") return undefined;
      return (Number(s.lessons) || 0) + " learned";
    }
    if (id === "answer") {
      const n = Number(s.keysLive);
      if (!Number.isFinite(n)) return "";
      const extra = s.reserve === true || s.nimKey === true;
      return n + " ready" + (extra && n === 0 ? " · reserve only" : "");
    }
    return undefined;
  } catch (e) {
    return undefined;
  }
}

function list(signals) {
  const s = signals || {};
  const caps = CAPS.map((c) => {
    let live = false;
    /* a throwing probe reads as off: an unknown state is not a working one */
    try { live = c.on(s) === true; } catch (e) { live = false; }
    const row = { id: c.id, label: c.label, where: c.where, live, need: c.need };
    const d = detail(c.id, s);
    if (d !== undefined) row.detail = d;
    return row;
  });
  const off = caps.filter((c) => !c.live);
  return { live: caps.length - off.length, total: caps.length, off: off.map((c) => c.id), caps };
}

module.exports = { list, CAPS };
