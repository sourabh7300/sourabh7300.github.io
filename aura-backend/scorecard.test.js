/* Scorecard checks.

   Run: node scorecard.test.js
*/
"use strict";
const fs = require("fs");
const path = require("path");
const S = require("./scorecard");
const B = require("./benchmark");

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ok " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " — " + JSON.stringify(extra) : "")); }
}

const FULL = {
  identity: { name: "AURA", tagline: "Voice-first, multimodal, self-checking assistant — not a chat wrapper.", edition: "2026.12" },
  benchmark: { pass: 25, total: 25, percent: 100, grade: "A+", floor: 90 },
  capabilities: { live: 4, total: 7, off: ["code", "accounts", "push"] },
  health: { keysLive: 2, lessons: 3, uptime: 480, srcBuild: "4616b1014a351f20", started: "2026-12-10T10:44:44Z" }
};

console.log("scorecard: the numbers a sponsor reads");
const c = S.build(FULL);
ok("the card carries the name and the tagline", c.name === "AURA" && /assistant/.test(c.tagline));
ok("the score is the benchmark run, not a copy", c.score.pass === 25 && c.score.total === 25 && c.score.percent === 100);
ok("the grade is the benchmark grade", c.score.grade === "A+");
ok("the floor is stated", c.score.floor === 90);
ok("the card says it is not a model benchmark", /not a model benchmark/i.test(c.score.note));
ok("capabilities keep the off names", c.capabilities.live === 4 && c.capabilities.off.length === 3);
ok("live counters are numbers", typeof c.live.keysLive === "number" && typeof c.live.lessons === "number");
ok("the build stamp is carried", c.live.srcBuild === "4616b1014a351f20");

console.log("\nscorecard: every claim has a command");
ok("there are six claims", c.claims.length === 6, c.claims.length);
ok("no claim is without a check", c.claims.every((x) => x.claim && x.check));
ok("each check names a real command or a URL", c.claims.every((x) => /^(node|curl)\s/.test(x.check)));
ok("the commands point at files that exist", c.claims.filter((x) => /^node /.test(x.check))
  .every((x) => fs.existsSync(path.join(__dirname, "..", x.check.split(" ")[1])) || fs.existsSync(path.join(__dirname, x.check.split(" ")[1]))));

console.log("\nscorecard: a broken signal is a zero, not a crash");
const bare = S.build({});
ok("no input still builds", bare.name === "AURA" && bare.score.total === 0 && bare.score.percent === 0, bare.score);
ok("an unknown percent falls back to pass/total", S.build({ benchmark: { pass: 3, total: 4 } }).score.percent === 75);
ok("a missing capability list is empty, not undefined", Array.isArray(S.build({}).capabilities.off));
ok("the payload carries no long token", !/[A-Za-z0-9_-]{40,}/.test(JSON.stringify(c)));

console.log("\nthe benchmark is reusable and honest");
const r1 = B.run();
const r2 = B.run();
ok("the run reports every case", r1.total === 25, r1.total);
ok("two runs give the same score", r1.pass === r2.pass && r1.percent === r2.percent, [r1.pass, r2.pass]);
ok("the live score is at or above the floor", r1.percent >= r1.floor, r1);
ok("the scorecard reads the same run", S.build({ benchmark: r1 }).score.percent === r1.percent);

console.log("\nroute: the scorecard is served and open");
const server = fs.readFileSync(path.join(__dirname, "server.js"), "utf8");
ok("server.js serves GET /v1/scorecard", /app\.get\("\/v1\/scorecard"/.test(server));
ok("/v1/scorecard is a public path", /req\.path === "\/v1\/scorecard"/.test(server));

console.log("\n" + (fail ? "FAILED " + fail + " (" + pass + " passed)" : "all " + pass + " checks passed"));
process.exit(fail ? 1 : 0);
