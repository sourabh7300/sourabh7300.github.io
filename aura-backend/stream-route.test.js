/* End-to-end check of the lesson loop through the streaming lane.

   Same idea as lessons-route.test.js, on /v1/chat/stream — the lane the page uses
   for voice and normal chat. A real server, a real POST, a canned upstream that
   streams a derailed draft in two deltas and [DONE].

   Ask 1: a 37-character vendor claim is short enough to skip the 90-character head
   gate. It must still be caught at the flush, rewritten, and stored as a lesson.
   Ask 2 shares two topic words and its model prompt must carry the correction block.

   Run: node stream-route.test.js        (needs ~10 s, no keys, no network)
*/
"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const PORT = 8891;
const LOG = path.join(os.tmpdir(), "aura-stream-route-" + Date.now() + ".jsonl");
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

/* read the SSE frames exactly like the page does: delta.text, then [DONE] */
async function ask(text) {
  const r = await fetch("http://127.0.0.1:" + PORT + "/v1/chat/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://sourabh7300.github.io" },
    body: JSON.stringify({ messages: [{ role: "user", content: text }] }),
    signal: AbortSignal.timeout(30000)
  });
  const type = r.headers.get("content-type") || "";
  const raw = await r.text();
  let answer = "", models = [], errors = [];
  for (const line of raw.split("\n")) {
    const s = line.replace(/^data:\s*/, "").trim();
    if (!s || s === "[DONE]") continue;
    try {
      const j = JSON.parse(s);
      if (j.delta) answer += j.delta;
      if (j.model) models.push(j.model);
      if (j.error) errors.push(j.error);
    } catch (e) { /* a non-JSON frame is not an answer */ }
  }
  return { status: r.status, type, answer, models, errors, raw };
}

function readLog() {
  try {
    return fs.readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean).map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
  } catch (e) { return []; }
}

(async () => {
  console.log("lessons through POST /v1/chat/stream");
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
    ok("the stream lane answers as SSE", a1.status === 200 && /text\/event-stream/.test(a1.type), { status: a1.status, type: a1.type });
    ok("the answer is not empty", a1.answer.trim().length > 0, a1.answer);
    ok("the short derailed draft never reached the stream",
      /AURA/i.test(a1.answer) && !/Nemotron|NVIDIA/i.test(a1.answer), a1.answer);

    const log1 = readLog();
    ok("a streaming draft was generated, then a repair was asked for",
      log1.some(l => l.kind === "stream" && !l.hasLesson) && log1.some(l => l.kind === "generate" && l.isRepair), log1);

    const h1 = await (await fetch("http://127.0.0.1:" + PORT + "/health", { signal: AbortSignal.timeout(5000) })).json();
    ok("the stream lane records the lesson", h1.lessons && h1.lessons.lessons === 1, h1.lessons);

    const a2 = await ask("tum kaun ho, kisne banaya");
    ok("the next question answers too", a2.status === 200 && a2.answer.trim().length > 0, a2.answer);
    const log2 = readLog();
    ok("the second prompt carried the correction block", log2.some(l => l.kind === "stream" && l.hasLesson), log2);
    const h2 = await (await fetch("http://127.0.0.1:" + PORT + "/health", { signal: AbortSignal.timeout(5000) })).json();
    ok("the lesson is kept, not dropped", h2.lessons && h2.lessons.lessons === 1, h2.lessons);
  } finally {
    try { child.kill(); await new Promise(r => { child.once("exit", r); setTimeout(r, 3000); }); } catch (e) { /* already gone */ }
    try { fs.unlinkSync(LOG); } catch (e) { /* no log written */ }
  }
  console.log("\n" + (fail ? "FAILED " + fail + " (" + pass + " passed)" : "all " + pass + " checks passed"));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("harness error:", e && e.message); process.exit(2); });
