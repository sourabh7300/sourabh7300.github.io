/* ============ DEBUG LOG — a failed step must leave a line ============

   The Gemini text lane returned nothing for months because its catch block was
   empty: the error object was dropped and the lane looked merely "busy". This
   helper gives every empty catch a voice, but only under AURA_DEBUG, so a normal
   run stays quiet and a bad one is explainable.

   The place is read from the stack, not typed into each call: a hand-written
   "server.js:230" goes wrong on the next edit above it. Error text can carry a
   request URL with an API key in it, so key-shaped strings are redacted first.
   ============================================================================ */
"use strict";

const SECRET = /((?:key|api_key|token|sig|signature)=)[^&\s"']+/gi;
const KEYISH = /\b(gsk_|sk-|AIza|xai-|hf_)[A-Za-z0-9_-]{6,}/g;

function redact(text) {
  return String(text == null ? "" : text)
    .replace(SECRET, "$1[redacted]")
    .replace(KEYISH, "[redacted]");
}

/* the first frame outside this file, as file.js:line */
function place() {
  const stack = String(new Error().stack || "").split("\n");
  for (let i = 1; i < stack.length; i++) {
    const m = stack[i].match(/\(?([^()\s]+):(\d+):\d+\)?$/);
    if (!m || /[\\/]debug\.js$/.test(m[1])) continue;
    return m[1].split(/[\\/]/).pop() + ":" + m[2];
  }
  return "?";
}

/* A best-effort miss is not a fault. A missing Python folder, an offline search
   lane or a provider that refuses one key happens on every boot and would make a
   raw count climb forever. So two things are counted: every call (caught), and the
   ones that look like a defect in our own code (unexpected). /health shows both;
   the second is the number worth reading. */
let caught = 0, expected = 0;
const MISS = /(\bENOENT\b|\bENOTDIR\b|\bEACCES\b|\bECONN|\bENETUNREACH\b|\bEAI_AGAIN\b|aborted|abort error|socket hang up|fetch failed|network|offline stub|Unexpected token|not valid JSON|JSON parse|\bHTTP [45]\d\d\b|rate.?limit|\b(?:401|403|404|429)\b)/i;
const DEFECT = /(TypeError|ReferenceError|RangeError|SyntaxError|is not a function|is not defined|Cannot read|Cannot set propert|Assignment to constant|not iterable|out of range)/;

/* a defect-shaped message that is not one of the known expected misses */
function isUnexpected(e) {
  const msg = String((e && (e.message || e)) || "").replace(/\s+/g, " ");
  return DEFECT.test(msg) && !MISS.test(msg);
}

function stats() { return { caught, unexpected: caught - expected }; }

function dbg(e) {
  caught++;
  if (!isUnexpected(e)) expected++;
  const flag = process.env.AURA_DEBUG;
  if (!flag || flag === "0") return;
  const detail = (e && (e.message || e)) || "no detail";
  try {
    console.log("[caught] " + place() + " — " + redact(detail).replace(/\s+/g, " ").slice(0, 200));
  } catch (err) { /* logging must never break the caller */ }
}

module.exports = { dbg, redact, stats, isUnexpected };
