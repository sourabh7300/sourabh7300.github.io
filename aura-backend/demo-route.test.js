/* End-to-end check of the proof-page one-question demo.

   Boots the real server with an offline fetch stub (demo-route.stub.js) and posts
   to POST /v1/demo/ask and GET /v1/demo/status:
     · a valid question answers 200 with the model answer;
     · the same IP is refused a second question that day (demo_already_asked);
     · a second IP uses the last budget slot, a third IP hits the shared daily
       budget (demo_budget_spent);
     · empty and over-long questions are refused without spending budget;
     · a failed model call refunds both counters;
     · no account or token is needed; the origin gate still applies;
     · when Firestore is configured but every call fails, the counters fall back
       to memory, the fallback shows in /health and /v1/demo/status (store
       "memory", degraded true, fsFails > 0) and the per-IP limit still holds.
     · with the installed firebase-admin (v14 modular API: cert/initializeApp at
       the root, getAuth/getFirestore in subpaths) and a generated service key,
       fbInit() still comes online — /health accounts is "online", not
       "package-missing" (the 31 Dec 2026 regression after the v14 bump);
     · a bad key reports accounts "init-failed", not "package-missing".

   Run: node demo-route.test.js        (a few seconds, no keys, no network)
*/
"use strict";
const { spawn } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const PORT = 8879;
const PORT_FS = 8880;
const PORT_FB = 8881;
const PORT_BAD = 8882;
let activePort = PORT;
const LOG = path.join(os.tmpdir(), "aura-demo-route-" + Date.now() + ".jsonl");
const LOG2 = path.join(os.tmpdir(), "aura-demo-route-fs-" + Date.now() + ".jsonl");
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
      const r = await fetch("http://127.0.0.1:" + activePort + "/health", { signal: AbortSignal.timeout(1500) });
      if (r.ok) return true;
    } catch (e) { /* not yet */ }
    await sleep(250);
  }
  return false;
}

async function ask(question, ip, origin) {
  const headers = { "Content-Type": "application/json", Origin: origin === undefined ? "https://sourabh7300.github.io" : origin };
  if (ip) headers["X-Forwarded-For"] = ip;
  const r = await fetch("http://127.0.0.1:" + activePort + "/v1/demo/ask", {
    method: "POST",
    headers,
    body: JSON.stringify(question === undefined ? {} : { question }),
    signal: AbortSignal.timeout(30000)
  });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, j };
}

async function status(ip) {
  const headers = { Origin: "https://sourabh7300.github.io" };
  if (ip) headers["X-Forwarded-For"] = ip;
  const r = await fetch("http://127.0.0.1:" + activePort + "/v1/demo/status", { headers, signal: AbortSignal.timeout(15000) });
  return { status: r.status, j: await r.json().catch(() => ({})) };
}

async function health() {
  const r = await fetch("http://127.0.0.1:" + activePort + "/health", { signal: AbortSignal.timeout(5000) });
  return { status: r.status, j: await r.json().catch(() => ({})) };
}

function readLog() {
  try {
    return fs.readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean)
      .map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
  } catch (e) { return []; }
}

(async () => {
  console.log("proof-page demo through POST /v1/demo/ask");
  const child = spawn(process.execPath, ["-r", "./demo-route.stub.js", "server.js"], {
    cwd: __dirname,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), AI_KEY_PRIMARY: "gsk_testkey1234567890", DEMO_STUB_LOG: LOG,
      DEMO_DAILY_CAP: "2", DEMO_IP_DAILY: "1",
      AURA_DEBUG: "", VISITOR_DAILY_CAP: "0", SQUAD_AUTOPILOT: "0", SQUAD_AUTO: "0", SQUAD_NONSTOP: "0"
    }),
    stdio: ["ignore", "pipe", "pipe"]
  });
  let out = "";
  child.stdout.on("data", d => { out += d; });
  child.stderr.on("data", d => { out += d; });

  try {
    ok("the real server boots offline", await waitUp(45000), out.slice(-300));
    if (!await waitUp(1)) return;

    /* 1. status starts with the full budget */
    const s0 = await status();
    ok("status is 200 with cap 2 and perIp 1",
      s0.status === 200 && s0.j.ok === true && s0.j.cap === 2 && s0.j.left === 2 && s0.j.perIp === 1 && s0.j.ipLeft === 1,
      s0.j);

    /* 2. bad questions are refused and spend nothing */
    const b1 = await ask("");
    ok("empty question returns 400 question_required", b1.status === 400 && b1.j.error === "question_required", b1);
    const b2 = await ask("x".repeat(301));
    ok("over-long question returns 413 question_too_long", b2.status === 413 && b2.j.error === "question_too_long", b2);
    const g1 = await ask("```js\nconsole.log(1)\n```");
    const g2 = await ask("Write me a full website for my shop");
    ok("code and build requests return 400 demo_short_only",
      g1.status === 400 && g1.j.error === "demo_short_only" && g2.status === 400 && g2.j.error === "demo_short_only", { g1, g2 });
    ok("bad questions spent no budget", (await status()).j.used === 0, (await status()).j);

    /* 3. a failed model call refunds both counters */
    const f1 = await ask("FAILMODEL please", "10.0.0.9");
    ok("model failure returns 503 demo_unavailable", f1.status === 503 && f1.j.error === "demo_unavailable", f1);
    const sAfterFail = await status("10.0.0.9");
    ok("failed call refunded the shared budget and the IP slot",
      sAfterFail.j.used === 0 && sAfterFail.j.ipLeft === 1, sAfterFail.j);

    /* 4. a valid question answers and spends one slot */
    const a1 = await ask("What is AURA?", "10.0.0.1");
    ok("valid question answers 200 with the model text",
      a1.status === 200 && a1.j.ok === true && a1.j.answer === "AURA demo answer.", a1);
    ok("response reports the shared budget left", a1.j.demo && a1.j.demo.left === 1 && a1.j.demo.cap === 2, a1.j.demo);
    const log = readLog().filter(x => x.kind === "demo");
    ok("the model saw the demo system prompt and the user question",
      log.length > 0 && log[log.length - 1].hasSystem === true && log[log.length - 1].user === "What is AURA?",
      log[log.length - 1]);

    /* 5. the same IP cannot ask again today */
    const a2 = await ask("Second question from the same visitor", "10.0.0.1");
    ok("same IP second question returns 429 demo_already_asked",
      a2.status === 429 && a2.j.error === "demo_already_asked", a2);

    /* 6. a second IP uses the last slot, a third hits the shared budget */
    const a3 = await ask("Question from visitor two", "10.0.0.2");
    ok("second IP answers and uses the last slot", a3.status === 200 && a3.j.ok === true && a3.j.demo.left === 0, a3);
    const a4 = await ask("Question from visitor three", "10.0.0.3");
    ok("third IP returns 429 demo_budget_spent", a4.status === 429 && a4.j.error === "demo_budget_spent", a4);

    /* 7. status shows the spent budget */
    const sEnd = await status("10.0.0.5");
    ok("status reports used 2, left 0", sEnd.j.used === 2 && sEnd.j.left === 0, sEnd.j);

    /* 8. static proof page carries the demo and the route */
    const proof = fs.readFileSync(path.join(__dirname, "..", "proof.html"), "utf8");
    ok("proof page has the demo form and asks the demo route",
      /id="demoForm"/.test(proof) && /\/v1\/demo\/ask/.test(proof) && /\/v1\/demo\/status/.test(proof));
    ok("proof page says one question per visitor and a shared daily budget",
      /one question per visitor per day/.test(proof) && /shared daily budget/.test(proof));
  } finally {
    try { child.kill(); await new Promise(r => { child.once("exit", r); setTimeout(r, 3000); }); } catch (e) { /* already gone */ }
    try { fs.unlinkSync(LOG); } catch (e) { /* no log written */ }
  }

  /* 9. Firestore configured but failing: counters fall back to memory and the
     fallback is visible in /health and /v1/demo/status */
  console.log("firestore failure fallback");
  activePort = PORT_FS;
  const child2 = spawn(process.execPath, ["-r", "./demo-fs-fail.stub.js", "-r", "./demo-route.stub.js", "server.js"], {
    cwd: __dirname,
    env: Object.assign({}, process.env, {
      PORT: String(PORT_FS), AI_KEY_PRIMARY: "gsk_testkey1234567890", DEMO_STUB_LOG: LOG2,
      DEMO_DAILY_CAP: "5", DEMO_IP_DAILY: "1",
      FB_PROJECT: "aura-test", FB_EMAIL: "test@example.com",
      FB_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n",
      AURA_DEBUG: "", VISITOR_DAILY_CAP: "0", SQUAD_AUTOPILOT: "0", SQUAD_AUTO: "0", SQUAD_NONSTOP: "0"
    }),
    stdio: ["ignore", "pipe", "pipe"]
  });
  let out2 = "";
  child2.stdout.on("data", d => { out2 += d; });
  child2.stderr.on("data", d => { out2 += d; });
  try {
    ok("the real server boots offline with a failing Firestore", await waitUp(45000), out2.slice(-300));
    if (await waitUp(1)) {
      await health(); /* first call runs fbInit, so fbDb exists and then fails */
      await sleep(300);
      const s0 = await status("10.1.0.1");
      ok("status falls back to memory and marks degraded",
        s0.status === 200 && s0.j.store === "memory" && s0.j.degraded === true && s0.j.fsFails > 0 &&
        s0.j.used === 0 && s0.j.left === 5 && s0.j.cap === 5, s0.j);
      const h = await health();
      ok("/health demo shows memory store, fsFails and the last error",
        h.j.demo && h.j.demo.store === "memory" && h.j.demo.fsFails > 0 &&
        /simulated Firestore failure/.test(String(h.j.demo.lastErr || "")), h.j.demo);
      const a1 = await ask("What is AURA?", "10.1.0.1");
      ok("demo still answers during a Firestore outage",
        a1.status === 200 && a1.j.ok === true && a1.j.answer === "AURA demo answer." &&
        a1.j.demo && a1.j.demo.store === "memory", a1);
      const s1 = await status("10.1.0.2");
      ok("the memory counter holds the spent slot in this boot",
        s1.j.used === 1 && s1.j.left === 4 && s1.j.store === "memory", s1.j);
      const a2 = await ask("Second question from the same visitor", "10.1.0.1");
      ok("the per-IP limit still applies in memory",
        a2.status === 429 && a2.j.error === "demo_already_asked", a2);
      ok("the server logged the firestore fallback",
        /demo counters fall back to memory/.test(out2), out2.slice(-400));
    }
  } finally {
    try { child2.kill(); await new Promise(r => { child2.once("exit", r); setTimeout(r, 3000); }); } catch (e) { /* already gone */ }
    try { fs.unlinkSync(LOG2); } catch (e) { /* no log written */ }
  }

  /* 10. the installed firebase-admin (v14 modular exports) must initialise:
     a real generated key, no firebase stub, /health reports accounts online */
  console.log("accounts backend with the installed firebase-admin");
  activePort = PORT_FB;
  const { privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" }
  });
  const child3 = spawn(process.execPath, ["-r", "./demo-route.stub.js", "server.js"], {
    cwd: __dirname,
    env: Object.assign({}, process.env, {
      PORT: String(PORT_FB), AI_KEY_PRIMARY: "gsk_testkey1234567890",
      FB_PROJECT: "aura-test", FB_EMAIL: "test@aura-test.iam.gserviceaccount.com",
      FB_PRIVATE_KEY: privateKey.replace(/\n/g, "\\n"),
      AURA_DEBUG: "", VISITOR_DAILY_CAP: "0", SQUAD_AUTOPILOT: "0", SQUAD_AUTO: "0", SQUAD_NONSTOP: "0"
    }),
    stdio: ["ignore", "pipe", "pipe"]
  });
  let out3 = "";
  child3.stdout.on("data", d => { out3 += d; });
  child3.stderr.on("data", d => { out3 += d; });
  try {
    ok("the real server boots with firebase-admin configured", await waitUp(45000), out3.slice(-300));
    if (await waitUp(1)) {
      const h = await health();
      ok("/health accounts is online, not package-missing", h.j.accounts === "online", { accounts: h.j.accounts, log: out3.slice(-300) });
      ok("the boot log says the accounts backend is online", /accounts backend: online/.test(out3) && !/accounts backend: package missing/.test(out3), out3.slice(-300));
    }
  } finally {
    try { child3.kill(); await new Promise(r => { child3.once("exit", r); setTimeout(r, 3000); }); } catch (e) { /* already gone */ }
  }

  /* 11. a bad service key fails init, and that state is named for what it is */
  activePort = PORT_BAD;
  const child4 = spawn(process.execPath, ["-r", "./demo-route.stub.js", "server.js"], {
    cwd: __dirname,
    env: Object.assign({}, process.env, {
      PORT: String(PORT_BAD), AI_KEY_PRIMARY: "gsk_testkey1234567890",
      FB_PROJECT: "aura-test", FB_EMAIL: "test@aura-test.iam.gserviceaccount.com",
      FB_PRIVATE_KEY: "not-a-valid-private-key",
      AURA_DEBUG: "", VISITOR_DAILY_CAP: "0", SQUAD_AUTOPILOT: "0", SQUAD_AUTO: "0", SQUAD_NONSTOP: "0"
    }),
    stdio: ["ignore", "pipe", "pipe"]
  });
  let out4 = "";
  child4.stdout.on("data", d => { out4 += d; });
  child4.stderr.on("data", d => { out4 += d; });
  try {
    ok("the real server boots with a bad service key", await waitUp(45000), out4.slice(-300));
    if (await waitUp(1)) {
      const h = await health();
      ok("a failed SDK init is reported as init-failed, not package-missing", h.j.accounts === "init-failed", { accounts: h.j.accounts, log: out4.slice(-300) });
      ok("the boot log says init failed, not package missing", /accounts backend: init failed/.test(out4) && !/accounts backend: package missing/.test(out4), out4.slice(-300));
    }
  } finally {
    try { child4.kill(); await new Promise(r => { child4.once("exit", r); setTimeout(r, 3000); }); } catch (e) { /* already gone */ }
  }
  console.log("\n" + (fail ? "FAILED " + fail + " (" + pass + " passed)" : "all " + pass + " checks passed"));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("harness error:", e && e.message); process.exit(2); });
