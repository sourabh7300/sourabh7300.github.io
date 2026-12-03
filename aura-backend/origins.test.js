/* Origin classification: our sites, Anna, localhost, sandboxed null and strangers.
   Run: node origins.test.js */
"use strict";
const O = require("./origins");

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? "  → " + JSON.stringify(extra) : "")); }
};

console.log("origins: who is calling");
ok("the owner's portfolio is ours", O.classify("https://sourabh7300.github.io") === "own");
ok("the Firebase app is ours", O.classify("https://aura-live-81185.web.app") === "own");
ok("Anna and its subdomains are ours", O.classify("https://anna.partners") === "anna" && O.classify("https://preview.anna.partners") === "anna");
ok("localhost is local", O.classify("http://127.0.0.1:8792") === "local" && O.classify("http://localhost:3000") === "local");
ok("a sandboxed iframe is its own kind", O.classify("null") === "null" && O.classify("") === "null");
ok("a stranger's domain is foreign", O.classify("https://aura-clone.example") === "foreign");
ok("a lookalike host is not 'own'", O.classify("https://sourabh7300.github.io.evil.example") === "foreign");
ok("an http origin is not accepted as ours", O.classify("http://sourabh7300.github.io") === "foreign");
ok("garbage does not crash the gate", O.classify("not a url") === "foreign");

console.log("\norigins: the copy counter");
const store = new Map();
const now = 1_800_000_000_000;
O.track(store, "https://sourabh7300.github.io", now);
O.track(store, "https://sourabh7300.github.io", now + 1000);
O.track(store, "https://copycat.example", now + 2000);
O.track(store, "null", now + 3000);
const rows = O.summary(store, 10);
ok("each host gets one row", rows.length === 3, rows);
ok("the busiest host is first", rows[0].host === "sourabh7300.github.io" && rows[0].count === 2);
ok("the stranger is recorded with its hostname", rows.some((r) => r.host === "copycat.example" && r.kind === "foreign"));
ok("a sandboxed iframe is labelled, not dropped", rows.some((r) => r.host === "(sandboxed iframe)"));
const s = O.strangers(rows);
ok("the summary separates ours from theirs", s.own === 1 && s.foreign === 1 && s.null === 1, s);
ok("a stranger host cannot flood the store", (function () {
  const big = new Map();
  for (let i = 0; i < 900; i++) O.track(big, "https://h" + i + ".example", now);
  return big.size <= 500;
})());

console.log("");
if (fail) { console.log(fail + " check(s) failed, " + pass + " passed"); process.exit(1); }
console.log("all " + pass + " origin checks passed");
