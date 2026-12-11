/* Test-only network stub for the study lane.
   Load with `node -r ./study-route.stub.js server.js`.

   Gemini and Groq return one valid poll JSON, one hint and one explanation, picked by the
   marker in the system prompt, so the whole study lane runs with no keys and no network.
   Everything else is refused.
*/
"use strict";

const POLL = {
  question: "In photosynthesis, which molecule is split to release the oxygen gas?",
  options: ["Carbon dioxide", "Water", "Glucose", "ATP"],
  answer: 1,
  explanation: "Water is split at photosystem II. The released electrons replace the ones lost by chlorophyll, and oxygen is the by-product.",
  concept: "light reactions"
};
const HINT = "Hint: the light reactions need an input that gives up electrons. Look for the option that is split, not the one that is made. Reply 1-4 when you pick.";
const EXPLAIN = "Step 1: the question is about light reactions.\nStep 2: water is split at photosystem II.\nStep 3: oxygen leaves as a gas.\n\nDoes this make sense? Tell me which line is unclear.";

function gemini(text) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }),
    text: async () => ""
  };
}
function chat(text) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: text } }], usage: { total_tokens: 40 } }),
    text: async () => ""
  };
}

function pick(body) {
  const b = String(body || "");
  if (/STUDY HINT/.test(b)) return HINT;
  if (/STUDY EXPLAIN/.test(b)) return EXPLAIN;
  return JSON.stringify(POLL);
}

globalThis.fetch = async function (url, init) {
  const u = String(typeof url === "string" ? url : (url && url.url) || "");
  const body = String((init && init.body) || "");
  if (u.includes("/v1beta/models")) {
    return { ok: true, status: 200, json: async () => ({ models: [{ name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] }] }), text: async () => "" };
  }
  if (u.includes(":generateContent")) return gemini(pick(body));
  if (u.includes("api.groq.com/openai/v1/chat/completions")) return chat(pick(body));
  if (u.includes("api.groq.com/openai/v1/models")) {
    return { ok: true, status: 200, json: async () => ({ data: [{ id: "openai/gpt-oss-120b" }] }), text: async () => "" };
  }
  throw new Error("offline stub: " + u.slice(0, 60));
};
