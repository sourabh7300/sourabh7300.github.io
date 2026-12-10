/* Test-only network stub. Load with `node -r ./lessons-route.stub.js server.js`.
   Every outbound socket is refused at the fetch layer, except Google's generateContent
   calls, which get canned drafts. The point is to drive the real chat route — the one
   the page posts to — with no keys and no network.

   Replies are chosen from the request body:
     lesson block present  → corrected answer, and a line is logged (proves the lesson
                             reached the model prompt)
     "FIX THE ANSWER" note → the repair lane's answer
     anything else         → a derailed draft that names a model (the guard must catch it)

   Groq chat calls are answered as an SSE stream, because the streaming lane reads
   `body.getReader()` and not JSON.
*/
"use strict";
const fs = require("fs");
const LOG = String(process.env.LESSON_STUB_LOG || "").trim();

function log(obj) {
  if (!LOG) return;
  try { fs.appendFileSync(LOG, JSON.stringify(obj) + "\n"); } catch (e) { /* log is best-effort */ }
}
function reply(text) {
  return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }), text: async () => "" };
}
/* the shape the streaming lane reads: two deltas, then [DONE] */
function sse(text) {
  const frame = (s) => "data: " + JSON.stringify({ choices: [{ delta: { content: s } }] }) + "\n\n";
  const parts = [text.slice(0, 12), text.slice(12), null];
  const body = new ReadableStream({
    start(c) {
      const enc = new TextEncoder();
      for (const p of parts) c.enqueue(enc.encode(p === null ? "data: [DONE]\n\n" : frame(p)));
      c.close();
    }
  });
  return { ok: true, status: 200, body, json: async () => ({}), text: async () => "" };
}

globalThis.fetch = async function (url, opts) {
  const u = String(typeof url === "string" ? url : (url && url.url) || "");
  const body = String((opts && opts.body) || "");
  if (u.includes("/v1beta/models?") || u.includes("/v1beta/models?key=")) {
    return { ok: true, status: 200, json: async () => ({ models: [{ name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] }] }) };
  }
  if (u.includes("api.groq.com/openai/v1/chat/completions")) {
    const hasLesson = body.includes("CORRECTION FROM AN EARLIER ANSWER");
    log({ kind: "stream", hasLesson });
    return sse(hasLesson ? "Main AURA hoon, Sourabh ka assistant." : "Main hoon Nemotron, NVIDIA ka model.");
  }
  if (u.includes(":generateContent")) {
    const hasLesson = body.includes("CORRECTION FROM AN EARLIER ANSWER");
    const isRepair = body.includes("FIX THE ANSWER");
    log({ kind: "generate", hasLesson, isRepair, hasSys: body.includes("systemInstruction"), len: body.length });
    if (hasLesson) return reply("Main AURA hoon, Sourabh ka assistant. Bolo, kya karna hai?");
    if (isRepair) return reply("Main AURA hoon, Sourabh ka assistant.");
    /* word order matters: the real guard reads "main hoon <model>" as the leak */
    return reply("Main hoon Nemotron, NVIDIA ka model.");
  }
  throw new Error("offline stub: " + u.slice(0, 60));
};
