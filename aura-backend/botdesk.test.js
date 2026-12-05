/* Bot desk tests: the board must report only real signals, rank the worst first,
   and never claim a fix that did not happen. Run: node botdesk.test.js */
"use strict";

const B = require("./botdesk");

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? "  → " + extra : "")); }
};

const NOW = Date.parse("2026-12-04T10:00:00Z");

function healthy(over) {
  return Object.assign({
    now: NOW,
    health: {
      keysTotal: 3, keysLive: 3, vision: true,
      claude: { available: true, workspace: true, ok: 2, fail: 0, lastErr: "" },
      build: "squad-v47", srcBuild: "squad-v47",
      bootStage: "ready", bootErr: null, crashes: [], accounts: true
    },
    squad: {
      enabled: true, day: "2026-12-04", cyclesToday: 2, maxCyclesPerDay: 30,
      progress: { done: 12, total: 30 }, queue: [], batch: null,
      sweep: { pass: 9, fail: 0, failed: [], at: NOW - 60000 },
      world: { stamp: "2026-12-04", brief: "quiet" },
      ships: [], fails: [], missions: [], reports: [{ at: NOW - 3600000, day: "2026-12-04", text: "report" }],
      log: [{ t: NOW - 60000, who: "erlang", msg: "9/9 checks green" }]
    }
  }, over || {});
}

console.log("\nbot desk: the roster");
const b = B.board(healthy());
ok("four bots are always on the desk", b.bots.length === 4 && b.bots.map(x => x.id).join(",") === "erlang,arthur,phoenix,kratos");
ok("a healthy squad shows every bot, not off", b.bots.every(x => x.state === "healthy" || x.state === "waiting"));
ok("erlang reports the real sweep score", /9\/9 checks green/.test(b.bots[0].line), b.bots[0].line);
ok("arthur reports shipped missions", /12\/30/.test(b.bots[1].line), b.bots[1].line);
ok("a healthy board has no high findings", b.counts.high === 0, JSON.stringify(b.counts));

const building = B.board(healthy({ squad: Object.assign(healthy().squad, { batch: { mission: "offline-outbox", cycles: 2, edits: 4 } }) }));
ok("a batch in progress makes ARTHUR working", building.bots[1].state === "working" && /offline-outbox/.test(building.bots[1].line), building.bots[1].line);

console.log("\nbot desk: real bugs become findings");
const crash = B.board(healthy({ health: Object.assign(healthy().health, { crashes: [{ at: NOW, kind: "uncaught", msg: "boom in chat lane" }] }) }));
ok("a crash is a high finding", crash.findings.some(f => f.id === "crashes" && f.sev === "high"));
ok("the crash finding carries the real message", /boom in chat lane/.test(crash.findings.find(f => f.id === "crashes").detail));
ok("a crash finding offers the scan action", crash.findings.find(f => f.id === "crashes").action === "scan");

const sweep = B.board(healthy({ squad: Object.assign(healthy().squad, { sweep: { pass: 7, fail: 2, failed: ["live page reachable — HTTP 502", "GitHub lane — refused"] } }) }));
ok("a failed sweep produces one finding per failed check", sweep.findings.filter(f => /^sweep-/.test(f.id)).length === 2);
ok("a sweep finding keeps the raw check line", sweep.findings.some(f => /HTTP 502/.test(f.detail)));

const queen = B.board(healthy({ health: Object.assign(healthy().health, { claude: { available: false, workspace: false, ok: 0, fail: 0 } }) }));
const c = queen.findings.find(f => f.id === "claude-off");
ok("a missing Claude key is reported honestly", !!c && c.sev === "med");
ok("the Claude fix names both env vars", /ANTHROPIC_API_KEY/.test(c.fix) && /ANTHROPIC_WORKSPACE_ID/.test(c.fix));

const unscoped = B.board(healthy({ health: Object.assign(healthy().health, { claude: { available: true, workspace: false, ok: 0, fail: 0 } }) }));
ok("a key without a workspace is its own finding", unscoped.findings.some(f => f.id === "claude-workspace"));

console.log("\nbot desk: release queue and crew state");
const queued = B.board(healthy({ squad: Object.assign(healthy().squad, { queue: [{ mission: "chat-search" }, { mission: "export-center" }] }) }));
ok("a waiting queue is a finding", queued.findings.some(f => f.id === "queue" && f.action === "publish"));
ok("the queue finding counts the entries", /2 verified fix/.test(queued.findings.find(f => f.id === "queue").title));
ok("publishing is the recommended action when a queue is waiting", queued.recommended === "publish", queued.recommended);

const off = B.board(healthy({ squad: Object.assign(healthy().squad, { enabled: false }) }));
ok("autopilot off is visible and offers the enable action", off.findings.some(f => f.id === "autopilot-off" && f.action === "enable"));
ok("autopilot off marks ARTHUR off", off.bots[1].state === "off");

const parked = B.board(healthy({ squad: Object.assign(healthy().squad, { missions: [{ id: "m1", state: { parked: true } }, { id: "m2", state: { parked: true } }] }) }));
ok("parked missions are reported with their ids", parked.findings.some(f => f.id === "parked" && /m1/.test(f.detail)));

console.log("\nbot desk: ordering and honesty");
const mixed = B.board(healthy({
  health: Object.assign(healthy().health, { crashes: [{ at: NOW, kind: "x", msg: "y" }] }),
  squad: Object.assign(healthy().squad, { queue: [{ mission: "a" }] })
}));
ok("high findings sort before med and low", mixed.findings[0].sev === "high" && mixed.findings[mixed.findings.length - 1].sev !== "high");
ok("counts add up to the finding list", mixed.counts.open === mixed.findings.length && mixed.counts.high + mixed.counts.med + mixed.counts.low === mixed.counts.open);

console.log("\nbot desk: today's fixes and the 7-day bars");
const ships = [
  { mission: "chat-search", sha: "abc1234", when: "2026-12-04T08:00:00Z" },
  { mission: "export-center", sha: "def5678", when: "2026-12-03T20:00:00Z" }
];
B.resetJournal();
B.record({ at: NOW, bot: "erlang", what: "bug scan", result: "9/9 green" });
const fixed = B.board(healthy({ squad: Object.assign(healthy().squad, { ships: ships }) }));
ok("only today's publishes count as today's fixes", fixed.fixes.filter(f => f.source === "publish").length === 1);
ok("a bot run today lands in today's fixes", fixed.fixes.some(f => f.source === "bot" && /bug scan/.test(f.what)));
ok("a fix row keeps its sha", fixed.fixes.some(f => /abc1234/.test(f.result)));
ok("the bar strip is seven days", fixed.bars.length === 7 && fixed.bars[6].day === "2026-12-04");
ok("bars count the real publishes per day", fixed.bars[6].count === 1 && fixed.bars[5].count === 1, JSON.stringify(fixed.bars.map(x => x.count)));

console.log("\nbot desk: journal bounds");
B.resetJournal();
for (let i = 0; i < 250; i++) B.record({ bot: "kratos", what: "run " + i, result: "ok" });
const j = B.journal(500);
ok("the journal is capped at 200 entries", j.length === 200, j.length);
ok("the newest journal entry is first", /run 249/.test(j[0].what), j[0].what);
ok("journal entries carry a real timestamp", typeof j[0].at === "number" && j[0].at > 0);

console.log("");
if (fail) { console.log(fail + " check(s) failed, " + pass + " passed"); process.exit(1); }
console.log("all " + pass + " bot-desk checks passed");
