/* End-to-end check of the lesson loop through the route the page actually posts to.

   Not the module: a real server, a real POST /v1/chat/completions, a canned upstream.
   Ask 1 gets a derailed draft, the guard rewrites it, and the pair must land in /health.
   Ask 2 shares two topic words and its model prompt must carry the correction block.

   Run: node lessons-route.test.js        (needs ~10 s, no keys, no network)
*/
"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const PORT = 8877;
const LOG = path.join(os.tmpdir(), "aura-lesson-route-" + Date.now() + ".jsonl");
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ok " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " — " + JSON.stringify(extra) : "")); }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function waitUp(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch("http://127.0.0.1:" + PORT + "/health", { signal: AbortSignal.timeout(1500) });
      if (r.ok) return true;
    } catch (e) { /* not yet */ }
    await sleep(250);
  }
  return false;
}

async function ask(text, systemText) {
  const messages = [];
  if (systemText) messages.push({ role: "system", content: systemText });
  messages.push({ role: "user", content: text });
  const r = await fetch("http://127.0.0.1:" + PORT + "/v1/chat/completions", {
    method: "POST",
    /* the private gate serves the owner's own sites, so the request looks like the page */
    headers: { "Content-Type": "application/json", Origin: "https://sourabh7300.github.io" },
    body: JSON.stringify({ messages }),
    signal: AbortSignal.timeout(30000)
  });
  const j = await r.json();
  return { status: r.status, content: (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "", model: j && j.model, source: (j && j.source) || null };
}

function readLog() {
  try {
    return fs.readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean).map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
  } catch (e) { return []; }
}

(async () => {
  console.log("lessons through POST /v1/chat/completions");
  const child = spawn(process.execPath, ["-r", "./lessons-route.stub.js", "server.js"], {
    cwd: __dirname,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), GEMINI_API_KEY: "test-key", LESSON_STUB_LOG: LOG,
      AURA_DEBUG: "", VISITOR_DAILY_CAP: "0", SQUAD_AUTOPILOT: "0", SQUAD_AUTO: "0"
    }),
    stdio: ["ignore", "pipe", "pipe"]
  });
  let out = "";
  child.stdout.on("data", d => { out += d; });
  child.stderr.on("data", d => { out += d; });

  try {
    ok("the real server boots offline", await waitUp(45000), out.slice(-300));
    if (!await waitUp(1)) return;

    const a1 = await ask("tum kaun ho bhai");
    ok("the page lane answers", a1.status === 200 && a1.content.length > 0, a1);
    ok("the derailed draft was replaced, not shown", /AURA/i.test(a1.content) && !/Nemotron|NVIDIA/i.test(a1.content), a1.content);
    const log1 = readLog();
    ok("a draft was generated, then a repair was asked for",
      log1.some(l => l.kind === "generate" && !l.isRepair && !l.hasLesson) && log1.some(l => l.kind === "generate" && l.isRepair), log1);

    const h1 = await (await fetch("http://127.0.0.1:" + PORT + "/health", { signal: AbortSignal.timeout(5000) })).json();
    ok("/health counts one lesson", h1.lessons && h1.lessons.lessons === 1, h1.lessons);

    const a2 = await ask("tum kaun ho, kisne banaya");
    ok("the next question answers too", a2.status === 200 && a2.content.length > 0, a2);
    const log2 = readLog();
    ok("the second prompt carried the correction block", log2.some(l => l.kind === "generate" && l.hasLesson), log2);
    const h2 = await (await fetch("http://127.0.0.1:" + PORT + "/health", { signal: AbortSignal.timeout(5000) })).json();
    ok("the lesson is kept, not dropped", h2.lessons && h2.lessons.lessons === 1, h2.lessons);

    const a3 = await ask("python ka latest version kya hai", "LIVE WEB RESULTS (fetched Thursday, 24 December 2026):\n[1] Python 3.15.2 released (2026-10-14) — https://www.python.org/downloads/\nhttps://www.python.org/downloads/");
    ok("a live answer carries its source line", a3.status === 200 && !!a3.source && a3.source.source === "python.org" && a3.source.date === "2026-10-14" && /checked /.test(a3.source.line || ""), a3.source);
  } finally {
    try { child.kill(); await new Promise(r => { child.once("exit", r); setTimeout(r, 3000); }); } catch (e) { /* already gone */ }
    try { fs.unlinkSync(LOG); } catch (e) { /* no log written */ }
  }
  console.log("\n" + (fail ? "FAILED " + fail + " (" + pass + " passed)" : "all " + pass + " checks passed"));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("harness error:", e && e.message); process.exit(2); });
