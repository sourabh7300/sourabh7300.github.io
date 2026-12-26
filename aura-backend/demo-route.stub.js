/* Test-only network stub for the proof-page demo route.
   Load with `node -r ./demo-route.stub.js server.js`.
   Every outbound call is refused except the Groq chat endpoint, which returns a
   canned demo answer. A question that contains FAILMODEL makes every model fail
   so the test can prove the budget is refunded. No keys, no network.

   Run through demo-route.test.js. */
"use strict";
const fs = require("fs");
const LOG = String(process.env.DEMO_STUB_LOG || "").trim();

function log(obj) {
  if (!LOG) return;
  try { fs.appendFileSync(LOG, JSON.stringify(obj) + "\n"); } catch (e) { /* best effort */ }
}

globalThis.fetch = async function (url, opts) {
  const u = String(typeof url === "string" ? url : (url && url.url) || "");
  let parsed = null;
  try { parsed = JSON.parse(String((opts && opts.body) || "{}")); } catch (e) { /* not JSON */ }
  if (u.includes("api.groq.com/openai/v1/chat/completions")) {
    const msgs = (parsed && Array.isArray(parsed.messages)) ? parsed.messages : [];
    const text = msgs.map(m => String((m && m.content) || "")).join("\n");
    const user = (msgs.filter(m => m && m.role === "user").pop() || {}).content || "";
    log({ kind: "demo", hasSystem: msgs.some(m => m && m.role === "system" && /PROOF DEMO/.test(String(m.content || ""))), user: String(user).slice(0, 80) });
    if (/FAILMODEL/.test(text)) {
      return { ok: false, status: 500, json: async () => ({}), text: async () => "upstream down" };
    }
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "AURA demo answer." } }] }), text: async () => "" };
  }
  if (u.includes("/v1beta/models")) {
    return { ok: true, status: 200, json: async () => ({ models: [] }), text: async () => "" };
  }
  throw new Error("offline stub: " + u.slice(0, 60));
};
