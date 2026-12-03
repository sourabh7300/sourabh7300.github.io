/* Version freshness checks, using the exact wrong answer that shipped on 3 Dec 2026.
   Run: node versions.test.js */
"use strict";
const V = require("./versions");

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? "  → " + JSON.stringify(extra) : "")); }
};

const Q = "What is the newest stable Python version and when was it released?";
const WRONG = "The newest stable Python version is Python 3.14.3, released on February 3, 2026.";
const RIGHT = "Python 3.15.2, released on 25 October 2026.";
const EVIDENCE = "Python 3.15.2 released on 25 October 2026. Python 3.14.10 released 25 October 2026. Python 3.13.18 also out.";

console.log("versions: reading numbers");
ok("finds the highest version, not the first", V.highest("3.13.18 and 3.15.2 and 3.14.10").raw === "3.15.2");
ok("treats two-part versions as valid", V.highest("node 22.11").raw === "22.11");
const ipOnly = V.highest("server 192.168.1.20 answered");
ok("ignores an IP address", !ipOnly || ipOnly.raw !== "192.168");
ok("a real version beside an IP is still read", (V.highest("server 192.168.1.20 runs 3.15.2") || {}).raw === "3.15.2");

console.log("\nversions: the real failure");
ok("a one-year-old release counts as behind", V.behind(Q, WRONG, EVIDENCE) === true);
ok("the correct answer is not flagged", V.behind(Q, RIGHT, EVIDENCE) === false);
ok("a quiet question is never flagged", V.behind("What is Python?", WRONG, EVIDENCE) === false);
ok("a different major line is not compared", V.behind(Q, "iPhone 18 is the newest model", EVIDENCE) === false);
ok("same version in both is fine", V.behind(Q, "Python 3.15.2 is the newest", EVIDENCE) === false);
ok("a two-part answer at the same version is fine", V.behind(Q, "the newest Python is 3.15", EVIDENCE) === false);
ok("no version in the answer means no claim to check", V.behind(Q, "It was released in October.", EVIDENCE) === false);
ok("no version in the evidence means nothing to compare", V.behind(Q, WRONG, "no release listed here") === false);
ok("Hindi question wording is understood", V.behind("python ka latest version kya hai", WRONG, EVIDENCE) === true);

console.log("");
if (fail) { console.log(fail + " check(s) failed, " + pass + " passed"); process.exit(1); }
console.log("all " + pass + " version checks passed");
