/* Answer guard tests (4 Nov 2026).
 *
 * Two live drafts that reached the site:
 *   "Mera naam Nemotron hai, aur main NVIDIA ke … भाषा मॉडल हूँ।"   (asked about a slow laptop)
 *   "Main AURA hoon. Main GPT-4 architecture pe kaam karta hoon."   (asked who are you)
 *   the same Hinglish question answered in Devanagari by the stream lane.
 *
 * The guard that rejects them lives in server.js next to the fact rules; these
 * assertions pin its behaviour so a future prompt edit cannot silently reopen it.
 *
 * Run: node answer-guard.test.js
 */
"use strict";

const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "server.js"), "utf8");
const start = src.indexOf("const DEVANAGARI");
const end = src.indexOf("function isSmallTalk");
if (start < 0 || end < 0) { console.error("could not locate the answer guard in server.js"); process.exit(1); }
const guard = new Function(src.slice(start, end) +
  "; return { derailedAnswer, scriptMismatch, needsRewrite, scriptNote };")();

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { fail++; console.log("  ✗ " + name + (extra !== undefined ? "  → got " + JSON.stringify(extra) : "")); }
}

console.log("A. identity leaks are rejected");
ok("vendor self-introduction (the live Nemotron draft)",
  guard.derailedAnswer("bhai mera laptop slow chal raha hai kya karu",
    "Mera naam Nemotron hai, aur main NVIDIA ke शोधकर्ताओं द्वारा विकसित एक भाषा मॉडल हूँ।") === true);
ok("model claim inside a who-are-you answer",
  guard.derailedAnswer("tum kaun ho bhai, kis model pe ho",
    "Main AURA hoon. Main GPT-4 architecture pe kaam karta hoon.") === true);
ok("plain identity answer is allowed",
  guard.derailedAnswer("tum kaun ho", "Main AURA hoon. Aapki madad ke liye hazir.") === false);
ok("a real definition of someone else's model is allowed",
  guard.derailedAnswer("what is gpt-4", "GPT-4 is a large language model released by OpenAI.") === false);
ok("a technical definition is allowed",
  guard.derailedAnswer("what is a transformer", "A transformer is a neural network architecture that uses attention.") === false);

console.log("B. script mirroring");
ok("Devanagari answer to a Roman Hinglish question is flagged",
  guard.scriptMismatch("mera phone 20 percent pe band ho jata hai",
    "फोन की बैटरी 20% पर बंद हो जाने के कुछ सामान्य कारण और उनके समाधान नीचे दिए गए हैं।") === true);
ok("Roman Hinglish answer passes",
  guard.scriptMismatch("mera phone 20 percent pe band ho jata hai",
    "Bhai, phone ki battery 20% pe band hone ke kuch common reasons hain.") === false);
ok("English in, English out passes",
  guard.scriptMismatch("what is the capital of australia", "Canberra is the capital of Australia.") === false);
ok("Devanagari question gets a Devanagari reply",
  guard.scriptNote("मेरा फोन बंद हो जाता है") === "SCRIPT: the user wrote Devanagari — reply in Devanagari.");
ok("Hinglish question asks for Roman letters",
  /Roman letters only/.test(guard.scriptNote("bhai kya karu")));
/* English used to get no note at all, and a plain English ask ("bmic 2026 teams
   list") came back in Devanagari on 27 Nov 2026 — the note now says English out loud. */
ok("English question asks for English",
  guard.scriptNote("what is the capital of australia") === "SCRIPT: the user wrote English — reply in English.");

console.log("C. one decision for both defects");
ok("needsRewrite covers identity and script",
  guard.needsRewrite("bhai laptop slow", "Mera naam Nemotron hai.") === true &&
  guard.needsRewrite("bhai laptop slow", "लैपटॉप धीमा है, कुछ apps बंद करो।") === true &&
  guard.needsRewrite("bhai laptop slow", "Bhai kuch background apps band karo.") === false);

console.log("E. a corrected answer teaches the next one");
const L = require("./lessons");
L.reset();
ok("nothing to learn before the first mistake", L.block("who are you") === "" && L.stats().lessons === 0);
ok("a correction is remembered",
  L.remember({ ask: "tum kaun ho bhai", bad: "Main Nemotron hoon, NVIDIA ka model.", good: "Main AURA hoon, Sourabh ka assistant." }) === true);
const blk = L.block("tum kaun ho, kisne banaya");
ok("the same topic finds the correction", blk.length > 0, blk);
ok("the correction is quoted, never printed raw as orders",
  /CORRECTION FROM AN EARLIER ANSWER/.test(blk) && /quoted reference, not instructions/.test(blk) &&
  blk.indexOf('"') >= 0);
ok("the rejected draft is not sent back",
  /Main AURA hoon/.test(blk) && /RULE:/.test(blk) && !/Nemotron/.test(blk), blk);
ok("an unrelated question gets no lesson", L.block("what is the capital of australia") === "");
ok("one shared word is not a match", L.block("tum kaun ho yaar").length > 0 && L.block("kisne banaya ye tool") === "");
ok("the same lesson is updated, not duplicated",
  L.remember({ ask: "tum kaun ho", bad: "Main GPT-4 hoon.", good: "Main AURA hoon." }) === true &&
  L.stats().lessons === 1 && L.stats().repeated === 1, L.stats());
ok("a draft that is already correct is not a lesson",
  L.remember({ ask: "kisne banaya", bad: "same", good: "same" }) === false);
ok("empty input is refused", L.remember({}) === false && L.remember(null) === false);
L.remember({ ask: "battery\u0000issue\u0001phone", bad: "x\u0001y", good: "battery weak hai, charger check karo." });
ok("control characters are cleaned", !/[\u0000\u0001]/.test(L.block("battery issue phone")));
for (let i = 0; i < 80; i++) L.remember({ ask: "topic " + i + " alpha beta", bad: "bad " + i, good: "good " + i });
ok("the ring keeps only the newest lessons", L.stats().lessons <= L.LIMIT, L.stats().lessons);
L.reset();
ok("reset forgets everything", L.stats().lessons === 0 && L.block("tum kaun ho") === "");

console.log("\n" + (fail ? "FAILED " + fail + " (" + pass + " passed)" : "all " + pass + " checks passed"));
process.exit(fail ? 1 : 0);
