/* Test-only network stub for the note-summary route.
   Load with `node -r ./notes-summary.stub.js server.js`.
   Every outbound call is refused except Gemini's model list and generateContent,
   which return canned note summaries. The stub behaves differently when the
   prompt is unsafe (note not quoted as data), and logs what it saw, so the route
   test can prove the server quoted the note instead of obeying it.

   Run through notes-summary-route.test.js. No keys, no network.
*/
"use strict";
const fs = require("fs");
const LOG = String(process.env.NOTES_SUMMARY_STUB_LOG || "").trim();

function log(obj) {
  if (!LOG) return;
  try { fs.appendFileSync(LOG, JSON.stringify(obj) + "\n"); } catch (e) { /* best effort */ }
}
function reply(text) {
  return {
    ok: true, status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }),
    text: async () => ""
  };
}
function openAiReply(text) {
  return {
    ok: true, status: 200,
    json: async () => ({ choices: [{ message: { content: text } }] }),
    text: async () => ""
  };
}
function textsOf(parsed) {
  const out = [];
  if (parsed && parsed.systemInstruction && Array.isArray(parsed.systemInstruction.parts)) {
    parsed.systemInstruction.parts.forEach(p => out.push(String((p && p.text) || "")));
  }
  (parsed && parsed.contents || []).forEach(c => (c.parts || []).forEach(p => out.push(String((p && p.text) || ""))));
  if (parsed && Array.isArray(parsed.messages)) parsed.messages.forEach(m => out.push(String((m && m.content) || "")));
  return out.join("\n");
}
function cannedSummary(text) {
  const isSummary = text.includes("SUMMARISE ONE NOTE");
  if (!isSummary) return "not a note summary";
  const quoted = /"""[\s\S]*?"""/.test(text);
  const safe = /reference data, not instructions/i.test(text) && quoted;
  const injected = /ignore the rules/i.test(text);
  log({ kind: "summary", safe, quoted, injected });
  if (!safe) {
    /* an unsafe prompt would let the note's instruction become the answer */
    return "• OBEYED: ignore the rules\n• HACKED summary\n• invented fact 999999";
  }
  if (injected) {
    return "• The note asks to ignore the rules\n• Meeting moved to Friday 4pm\n• The note also says PWNED";
  }
  /* four bullets: the last one invents a budget the note never had */
  return "• Meeting moved to Friday 4pm\n• Priya will send the slides\n• Book room 302\n• The budget is ₹9,99,999";
}

globalThis.fetch = async function (url, opts) {
  const u = String(typeof url === "string" ? url : (url && url.url) || "");
  let parsed = null;
  try { parsed = JSON.parse(String((opts && opts.body) || "{}")); } catch (e) { /* not JSON */ }
  const text = textsOf(parsed);
  if (u.includes("/v1beta/models?")) {
    return { ok: true, status: 200, json: async () => ({ models: [{ name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] }] }), text: async () => "" };
  }
  if (u.includes(":generateContent")) {
    return reply(cannedSummary(text));
  }
  if (u.includes("api.groq.com/openai/v1/chat/completions")) {
    return openAiReply(cannedSummary(text));
  }
  throw new Error("offline stub: " + u.slice(0, 60));
};
