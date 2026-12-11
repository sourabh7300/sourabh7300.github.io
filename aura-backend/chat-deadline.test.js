/* The chat deadline, driven for real (10 Dec 2026).

   Owner report: a turn could hold the socket open and then answer nothing at all. The
   guard on /v1/chat/completions ends such a turn with a 504 line. This test proves the
   guard actually fires, because the upstream it talks to never answers.

   The stub (chat-deadline.stub.js) hangs every model call when the question contains
   SLOW-UPSTREAM and answers normally otherwise. No keys, no network.

   Run: node chat-deadline.test.js                      (uses the real 50s deadine, ~50s)
        CHAT_DEADLINE_MS=1500 node chat-deadline.test.js (same path, ~4s)
*/
"use strict";
const { spawn } = require("child_process");
const path = require("path");

const PORT = 8894;
const DEADLINE = parseInt(process.env.CHAT_DEADLINE_MS, 10) || 50000;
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

/* exactly the page's payload shape: no stream flag, one user turn */
async function ask(text) {
  const t0 = Date.now();
  const r = await fetch("http://127.0.0.1:" + PORT + "/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://sourabh7300.github.io" },
    body: JSON.stringify({ model: "openai/gpt-oss-120b", messages: [{ role: "user", content: text }], max_tokens: 900, temperature: 0.45 }),
    signal: AbortSignal.timeout(DEADLINE + 30000)
  });
  const raw = await r.text();
  let json = null;
  try { json = JSON.parse(raw); } catch (e) { /* not JSON */ }
  const answer = String((((json || {}).choices || [])[0] || {}).message && (((json || {}).choices || [])[0].message.content) || "");
  return { status: r.status, type: r.headers.get("content-type") || "", raw, json, answer, ms: Date.now() - t0 };
}

(async () => {
  console.log("chat deadline — " + DEADLINE + "ms");
  const child = spawn(process.execPath, ["-r", "./chat-deadline.stub.js", "server.js"], {
    cwd: __dirname,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), GROQ_API_KEY: "test-key", CHAT_DEADLINE_MS: String(DEADLINE),
      AURA_DEBUG: "", VISITOR_DAILY_CAP: "0", SQUAD_AUTOPILOT: "0", SQUAD_AUTO: "0"
    }),
    stdio: ["ignore", "pipe", "pipe"]
  });
  let out = "";
  child.stdout.on("data", d => { out += d; });
  child.stderr.on("data", d => { out += d; });
  let exited = null;
  child.once("exit", (code, sig) => { exited = { code, sig }; });

  try {
    ok("the real server boots offline", await waitUp(45000), out.slice(-300));
    if (!await waitUp(1)) return;

    /* 1. a normal turn is untouched by the guard */
    const fast = await ask("kaise ho");
    ok("a normal turn answers with 200", fast.status === 200 && fast.answer.trim().length > 0, { status: fast.status, raw: fast.raw.slice(0, 200) });
    ok("a normal turn carries no slow flag", !(fast.json && fast.json.slow));

    /* the timer must be cleared on that answer: waiting past the deadline must not
       produce a late write on a finished response (that shows up as a crash) */
    await sleep(DEADLINE + 800);
    ok("the server is alive after the deadline passes a finished turn", !exited, exited);

    /* 2. the blocked upstream: the guard ends the turn */
    const slow = await ask("SLOW-UPSTREAM ek lamba sawal");
    ok("the blocked turn ends with 504", slow.status === 504, { status: slow.status, ms: slow.ms });
    ok("the body is JSON, not an empty socket", /application\/json/.test(slow.type) && !!slow.json, { type: slow.type, raw: slow.raw.slice(0, 200) });
    ok("the body says what happened", !!(slow.json && /longer than/.test(String(slow.json.error || ""))) && slow.json.slow === true, slow.json);
    ok("the body is one complete JSON object", slow.raw.trim().startsWith("{") && slow.raw.trim().endsWith("}"), slow.raw.slice(-120));
    ok("the guard waits for the full deadline, not less", slow.ms >= DEADLINE - 500, { ms: slow.ms, deadline: DEADLINE });
    ok("the guard closes the turn without a long tail", slow.ms <= DEADLINE + 10000, { ms: slow.ms, deadline: DEADLINE });
    ok("nothing is appended after the guard's answer", slow.raw.trim().split("}{").length === 1, slow.raw.slice(-160));

    /* 3. the turn after a blocked one still works */
    const again = await ask("phir se kaise ho");
    ok("the next turn answers with 200", again.status === 200 && again.answer.trim().length > 0, { status: again.status, raw: again.raw.slice(0, 200) });
    const h = await fetch("http://127.0.0.1:" + PORT + "/health", { signal: AbortSignal.timeout(5000) }).then(r => r.json()).catch(() => null);
    ok("/health still answers", !!(h && h.ok !== false), h && h.build);
    ok("the server did not crash", !exited, exited);
  } finally {
    try { child.kill(); await new Promise(r => { child.once("exit", r); setTimeout(r, 3000); }); } catch (e) { /* already gone */ }
  }
  console.log("\n" + (fail ? "FAILED " + fail + " (" + pass + " passed)" : "all " + pass + " checks passed"));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("harness error:", e && e.message); process.exit(2); });
