/* Capability ledger checks.

   Run: node capabilities.test.js
*/
"use strict";
const fs = require("fs");
const path = require("path");
const C = require("./capabilities");

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ok " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " — " + JSON.stringify(extra) : "")); }
}

const FULL = { keysLive: 2, reserve: true, nimKey: false, vision: true, search: "tavily", codeLane: true, accounts: "online", push: "ready", lessons: 4 };

console.log("ledger: a signal, not a promise");
const all = C.list(FULL);
ok("every capability is live when every signal is set", all.live === all.total && all.off.length === 0, all);
ok("the count equals the rows", all.total === all.caps.length && all.caps.length === 7, all.total);
ok("ids are unique", new Set(all.caps.map((c) => c.id)).size === all.caps.length);
ok("every row has a label, a file and a need", all.caps.every((c) => c.label && c.where && c.need), all.caps.map((c) => c.id));
ok("memory reports how many it learned", all.caps.find((c) => c.id === "memory").detail === "4 learned");

console.log("\nledger: a missing signal is off, not live");
const bare = C.list({});
ok("no signals means nothing is live", bare.live === 0 && bare.off.length === 7, bare);
ok("memory needs its count too", bare.off.includes("memory"));
ok("an unknown signal never reads as live", bare.off.includes("answer") && bare.off.includes("vision") && bare.off.includes("search"));
const noKey = C.list(Object.assign({}, FULL, { keysLive: 0, reserve: false, nimKey: false }));
ok("no model key turns the answer off", noKey.off.includes("answer"), noKey);
ok("the answer row names what is missing", /model key/.test(noKey.caps.find((c) => c.id === "answer").need));
const reserve = C.list(Object.assign({}, FULL, { keysLive: 0, reserve: true }));
ok("a reserve key keeps the answer on", !reserve.off.includes("answer"), reserve);

console.log("\nledger: a provider string decides search, not a promise");
for (const s of ["off", "none", "missing", "", "disabled"]) {
  ok("search is off for " + JSON.stringify(s), C.list(Object.assign({}, FULL, { search: s })).off.includes("search"));
}
for (const s of ["tavily", "free", "google"]) {
  ok("search is live for " + JSON.stringify(s), !C.list(Object.assign({}, FULL, { search: s })).off.includes("search"));
}

console.log("\nledger: a partial state is named");
ok("push bad-length is off", C.list(Object.assign({}, FULL, { push: "bad-length:81/38" })).off.includes("push"));
ok("accounts pending is off", C.list(Object.assign({}, FULL, { accounts: "pending" })).off.includes("accounts"));
ok("a signal that throws is off, not a crash", (() => {
  const s = { keysLive: 1, reserve: true };
  Object.defineProperty(s, "vision", { get() { throw new Error("boom"); }, enumerable: true });
  const r = C.list(s);
  return r.off.includes("vision") && !r.off.includes("answer");
})());

console.log("\nledger: counts only, no key value");
const one = JSON.stringify(C.list(Object.assign({}, FULL, { keysLive: 1 })));
ok("the payload stays short", one.length < 1400, one.length);
ok("no long token-shaped string leaks", !/[A-Za-z0-9_-]{32,}/.test(one));

console.log("\nroute: the ledger is served and open");
const server = fs.readFileSync(path.join(__dirname, "server.js"), "utf8");
ok("server.js serves GET /v1/capabilities", /app\.get\("\/v1\/capabilities"/.test(server));
ok("/v1/capabilities is a public path", /req\.path === "\/v1\/capabilities"/.test(server));
ok("the route reads the ledger, not a typed list", /capabilities"?\)\.list\(|CAPS\.list\(/.test(server));

console.log("\n" + (fail ? "FAILED " + fail + " (" + pass + " passed)" : "all " + pass + " checks passed"));
process.exit(fail ? 1 : 0);
