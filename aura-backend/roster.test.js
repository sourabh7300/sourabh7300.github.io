/* Checks the model-roster rules with no network and no key.
   Run: node aura-backend/roster.test.js */
"use strict";
const R = require("./roster");

let fails = 0;
function ok(name, cond) {
  if (cond) { console.log("ok   " + name); return; }
  console.log("FAIL " + name); fails++;
}

/* 1 — a configured id the account offers is live */
const a = R.compare("a,b,c", ["a", "c", "d"]);
ok("live ids are the configured ones the account offers", a.live.length === 2 && a.live[0] === "a" && a.live[1] === "c");
ok("checked is true when the provider answered", a.checked === true);

/* 2 — a retired id is reported, never dropped silently */
ok("a configured id the account does not offer is retired", a.retired.length === 1 && a.retired[0] === "b");

/* 3 — an empty provider list is "not checked", not "all retired" */
const b = R.compare("a,b", []);
ok("no provider list means not checked", b.checked === false);
ok("an unchecked roster does not call anything retired", b.retired.length === 0);
ok("an unchecked roster keeps the configured ids", b.configured.length === 2);

/* piece 4 — pick: first configured that is live */
ok("pick prefers a configured live id", R.pick("x,y,z", ["y", "z"]) === "y");
ok("pick falls back to the first offered id", R.pick("gone1,gone2", ["fresh"]) === "fresh");
ok("pick keeps what it had when the probe failed", R.pick("keep,this", []) === "keep");
ok("pick survives an empty everything", R.pick("", []) === "");

/* 5 — input shapes: an env string and an array must read the same */
ok("a comma string is split", R.list("a, b ,,c").join("|") === "a|b|c");
ok("duplicates collapse", R.list(["a", "a", "b"]).join("|") === "a|b");
ok("compare accepts a string on both sides", R.compare("a,b", "a,b").live.length === 2);

/* 6 — summary is counts only, so it is safe on /health */
const s = R.summary("a,b,c", ["a"]);
ok("summary counts live and names retired", s.configured === 3 && s.live === 1 && s.retired.join() === "b,c");
ok("summary of an unchecked roster says null, not zero", R.summary("a,b", []).live === null);

console.log(fails ? "\n" + fails + " check(s) failed" : "\nmodel roster OK");
process.exit(fails ? 1 : 0);
