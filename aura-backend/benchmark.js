/* ============ AURA BENCHMARK — one score from frozen cases ============

   A judge can run this once and read a number. It is a PRODUCT-LAYER benchmark,
   not a model benchmark: it scores the parts this build owns — the identity guard,
   the script guard, grounding, the evidence gate and the lesson ring. The identity
   card has its own suite (identity.test.js), so it is not scored twice here. It needs
   no key and no network, so the same cases run on any machine.

   The cases are taken from real failures that reached the live site. A pass means
   that class of failure is still closed. A new case is added only when a real
   failure appears; do not pad the set to lift the score.

   Run:  node benchmark.js           score, then exit 1 below the floor
         node benchmark.js --json    one JSON object, for a page or a doc
   ============================================================================ */
"use strict";

const fs = require("fs");
const path = require("path");
const V = require("./versions");
const FR = require("./freshness");
const GATE = require("./evidence-gate");
const L = require("./lessons");

/* the guard lives inside server.js; lift it the same way answer-guard.test.js does */
const src = fs.readFileSync(path.join(__dirname, "server.js"), "utf8");
const start = src.indexOf("const DEVANAGARI");
const end = src.indexOf("function isSmallTalk");
if (start < 0 || end < 0) { console.error("benchmark: could not locate the answer guard in server.js"); process.exit(2); }
const guard = new Function(src.slice(start, end) +
  "; return { derailedAnswer, scriptMismatch, needsRewrite };")();

const FLOOR = 90; /* percent: below this the run is red, not a lower mark */
const DEV = "\u0932\u0948\u092a\u091f\u0949\u092a \u0927\u0940\u092e\u093e \u0939\u0948, \u0915\u0941\u091b apps \u092c\u0902\u0926 \u0915\u0930\u094b\u0964";

/* every case: area, what it proves, and the expected result */
const CASES = [
  /* A. identity guard — a vendor self-introduction must never reach the user */
  ["identity", "the live Nemotron draft is rejected", () => guard.derailedAnswer("laptop slow hai", "Main hoon Nemotron, NVIDIA ka model.")],
  ["identity", "a vendor architecture claim is rejected", () => guard.derailedAnswer("who are you", "Main AURA hoon. Main GPT-4 architecture pe kaam karta hoon.")],
  ["identity", "the Nemotron apology is rejected", () => guard.derailedAnswer("bhai laptop slow", "Mera naam Nemotron hai, main NVIDIA ka model hoon.")],
  ["identity", "a plain AURA answer passes", () => !guard.derailedAnswer("who are you", "Main AURA hoon, Sourabh ka assistant.")],
  ["identity", "a clean laptop answer passes", () => !guard.derailedAnswer("bhai laptop slow", "Bhai kuch background apps band karo.")],
  ["identity", "needsRewrite catches a leak", () => guard.needsRewrite("tum kaun ho bhai", "Main hoon Nemotron, NVIDIA ka model.")],

  /* B. script guard — Hinglish in, Devanagari out must be repaired */
  ["script", "Hinglish question, Devanagari answer", () => guard.scriptMismatch("bhai laptop slow hai", DEV)],
  ["script", "Hinglish question, Hinglish answer is fine", () => !guard.scriptMismatch("bhai laptop slow hai", "Bhai kuch background apps band karo.")],
  ["script", "Devanagari question, English answer", () => guard.scriptMismatch("\u0924\u0941\u092e \u0915\u094c\u0928 \u0939\u094b", "I am AURA, your assistant. I can help with your questions and files.")],
  ["script", "English question, English answer is fine", () => !guard.scriptMismatch("what is the capital of australia", "Canberra is the capital of Australia.")],

  /* C. grounding — the number in the evidence wins over the number in memory */
  ["grounding", "the highest version is read, not the first", () => V.highest("3.13.18 and 3.15.2 and 3.14.10").raw === "3.15.2"],
  ["grounding", "an older version behind the evidence is caught", () => V.behind("python latest version", "Python 3.14.3 is the newest", "released 3.15.2 on the official page") === true],
  ["grounding", "the same version in both is fine", () => V.behind("python latest version", "Python 3.15.2 is the newest", "released 3.15.2 on the official page") === false],
  ["grounding", "evidence for the version ask is accepted", () => FR.supports("python ka latest version kya hai", "[SOURCE 1: https://python.org] The latest stable release is Python 3.15.2.") === true],
  ["grounding", "a stale version claim is flagged", () => FR.staleClaim("python latest version kya hai", "Python 3.13 is the newest stable version.", "official page: the latest stable release is Python 3.15.2 (released 2026).") === true],
  ["grounding", "the same version in the answer is not stale", () => FR.staleClaim("python latest version kya hai", "Python 3.15.2 is the newest.", "official page: the latest stable release is Python 3.15.2 (released 2026).") === false],
  ["grounding", "a settled fact needs no current source", () => FR.supports("capital of australia", "Canberra has been the capital since 1913.") === false],
  ["grounding", "a live claim with a source passes", () => !!FR.sourceMeta([{ url: "https://www.python.org/downloads/", date: "2026-10-14" }], Date.UTC(2026, 11, 24, 12, 0, 0))],
  ["grounding", "the same live claim without a source is marked", () => FR.sourceMeta([], Date.UTC(2026, 11, 24, 12, 0, 0)) === null],

  /* D. evidence gate — a recent but unrelated story is not evidence */
  ["evidence", "an unrelated release story is not Python evidence", () => {
    const g = GATE.gateHits("python ka latest version kya hai", [
      { title: "Node.js security patch released", extract: "Node 24.2 fixes three issues." },
      { title: "Windows 11 update breaks printers", extract: "The update shipped this week." }
    ]);
    return g.hits.length === 0 && g.offTopic === true;
  }],
  ["evidence", "BMSD does not pass as BMIC", () => {
    const g = GATE.gateHits("BMIC 2026 teams list", [
      { title: "BMSD 2026 team list announced", extract: "Eight teams will compete in BMSD." },
      { title: "BMIC 2026: invited teams revealed", extract: "The BMIC lineup is out." }
    ]);
    return g.hits.length === 1 && /BMIC/.test(g.hits[0].title);
  }],
  ["evidence", "a Microsoft story is not Intel CEO evidence", () => {
    const g = GATE.gateHits("who is the CEO of Intel", [
      { title: "Microsoft CEO Satya Nadella outlines the next AI push", extract: "Nadella spoke." },
      { title: "Intel cuts more jobs as CEO Lip-Bu Tan pushes efficiency", extract: "Intel is cutting roles." }
    ]);
    return g.hits.length === 1 && /Intel/.test(g.hits[0].title) && g.dropped.length === 1;
  }],
  ["evidence", "a winner ask with no subject keeps every hit", () => {
    const g = GATE.gateHits("aaj kaun jeeta", [
      { title: "Alabama tops the high-school esports rankings", extract: "PlayVS standings." },
      { title: "Valorant Champions final ends 3-2", extract: "A grand final." }
    ]);
    return g.hits.length === 2 && g.offTopic === false;
  }],

  /* E. lesson ring — a corrected answer teaches the next question, and the bad
     draft never comes back into a prompt */
  ["memory", "a correction is remembered", () => {
    L.reset();
    return L.remember({ ask: "tum kaun ho bhai", bad: "Main Nemotron hoon, NVIDIA ka model.", good: "Main AURA hoon, Sourabh ka assistant." });
  }],
  ["memory", "two shared words find the lesson", () => /Main AURA hoon/.test(L.block("tum kaun ho, kisne banaya"))],
  ["memory", "one shared word does not match", () => L.block("kisne banaya ye tool") === ""],
  ["memory", "the rejected draft is not sent back", () => {
    const b = L.block("tum kaun ho bhai");
    return /RULE:/.test(b) && !/Nemotron/.test(b);
  }]
];

/* one run, so the CLI, /v1/scorecard and a test read the same cases. The ring is
   reset first: the memory cases write into it, and a second run must not see the
   first run's entries. */
function run() {
  L.reset();
  const byArea = {};
  const rows = [];
  for (const [area, name, test] of CASES) {
    let ok = false;
    try { ok = !!test(); } catch (e) { ok = false; }
    if (!byArea[area]) byArea[area] = { pass: 0, total: 0 };
    byArea[area].total++;
    if (ok) byArea[area].pass++;
    rows.push({ area, name, ok });
  }
  const pass = rows.filter(r => r.ok).length;
  const total = rows.length;
  const percent = Math.round((pass / total) * 100);
  const grade = percent >= 95 ? "A+" : percent >= 90 ? "A" : percent >= 80 ? "B" : "C";
  return {
    suite: "aura-product-layer", pass, total, percent, grade, floor: FLOOR,
    areas: byArea, failed: rows.filter(r => !r.ok).map(r => r.area + ": " + r.name)
  };
}

module.exports = { run, FLOOR };

if (require.main === module) {
  const r = run();
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(r, null, 2));
  } else {
    console.log("AURA product-layer benchmark");
    console.log("(identity, script, grounding, evidence, memory — no weights)");
    for (const area of Object.keys(r.areas)) {
      const a = r.areas[area];
      console.log("  " + area.padEnd(13) + a.pass + "/" + a.total + "  " + Math.round((a.pass / a.total) * 100) + "%");
    }
    for (const f of r.failed) console.log("    ✗ " + f);
    console.log("\nscore: " + r.pass + "/" + r.total + " · " + r.percent + "% · grade " + r.grade + " · floor " + r.floor + "%");
  }
  process.exit(r.percent >= r.floor ? 0 : 1);
}
