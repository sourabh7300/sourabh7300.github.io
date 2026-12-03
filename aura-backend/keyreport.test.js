/* Key-bank report checks: state per slot, no key material, and a dead key never
   wins over a healthy one.
   Run: node keyreport.test.js */
"use strict";
const K = require("./keyreport");

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? "  → " + JSON.stringify(extra) : "")); }
};

const NOW = 1_800_000_000_000;
const A = "gsk_aaaaaaaaaaaaaaaaaaaa1111";
const B = "gsk_bbbbbbbbbbbbbbbbbbbb2222";
const C = "gsk_cccccccccccccccccccc3333";
const pool = [A, B, C];

const cool = new Map([[B, NOW + 45_000], [C, NOW + 24 * 3600_000]]);
const stat = new Map([[A, { fail: 0, ms: 400, used: NOW - 3_000 }], [B, { fail: 3, ms: 900, used: NOW - 60_000 }]]);
const rows = K.report(pool, { now: NOW, cool, stat });

console.log("keyreport: what the owner sees");
ok("every slot is listed", rows.length === 3);
ok("a healthy key reads ok", rows[0].state === "ok");
ok("a cooling key shows its remaining seconds", rows[1].state === "cooling" && rows[1].coolIn === 45, rows[1]);
ok("a 24h cooldown is a dead key", rows[2].state === "dead", rows[2]);
ok("the last slot is the maker's reserved key", rows[2].role === "reserved" && rows[0].role === "public");
ok("the report carries only the last four characters", rows.every((r) => r.tail.length === 4 && !("key" in r)));
ok("no key material leaks into the report", JSON.stringify(rows).indexOf("aaaaaaaaaaaaaaaa") === -1);

console.log("\nkeyreport: failover, the same function pickKey calls");
const s = K.summary(rows);
ok("the summary counts each state", s.total === 3 && s.ok === 1 && s.cooling === 1 && s.dead === 1, s);
/* the 429 path: one key is cooling, the very next call must land on another one */
const afterCool = K.pick(pool, { now: NOW, cool: new Map([[A, NOW + 45_000]]), stat });
ok("a cooled key is skipped for the next live one", afterCool && afterCool !== A, afterCool);
ok("with every key equally healthy the untried one is used", afterCool === C, afterCool);
ok("the healthiest live key wins", (function () {
  const st = new Map([[B, { fail: 0, ms: 300, used: NOW - 5000 }], [A, { fail: 4, ms: 2000, used: NOW - 1000 }]]);
  return K.pick([A, B], { now: NOW, cool: new Map(), stat: st }) === B;
})());
ok("on a near tie the key used longest ago goes first", (function () {
  const st = new Map([[A, { fail: 0, ms: 500, used: NOW - 1000 }], [B, { fail: 0, ms: 520, used: NOW - 90000 }]]);
  return K.pick([A, B], { now: NOW, cool: new Map(), stat: st }) === B;
})());
ok("the maker borrows a public key when his own is cooling", K.pick([A], { now: NOW, cool: new Map([[A, NOW + 60_000]]), stat, borrow: [B] }) === B);
ok("a fully cooling pool returns null so the reserve brain can answer", K.pick(pool, { now: NOW, cool: new Map(pool.map((k) => [k, NOW + 90_000])), stat }) === null);
ok("a dead key is never chosen while a live one exists", K.pick(pool, { now: NOW, cool: new Map([[C, NOW + 24 * 3600_000]]), stat }) !== C);
const weakOnly = K.report(pool, { now: NOW, cool: new Map(), stat: new Map([[A, { fail: 12, ms: 900, used: NOW }]]) });
ok("a key that keeps failing is marked weak", weakOnly[0].state === "weak", weakOnly[0]);

console.log("");
if (fail) { console.log(fail + " check(s) failed, " + pass + " passed"); process.exit(1); }
console.log("all " + pass + " key-report checks passed");
