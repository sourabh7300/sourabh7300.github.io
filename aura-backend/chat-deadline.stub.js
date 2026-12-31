/* Test-only network stub. Load with `node -r ./chat-deadline.stub.js server.js`.

   Two behaviours, chosen from the request body:
     the user question contains SLOW-UPSTREAM → the model call never settles (a blocked
                                                 upstream, not a fast error)
     anything else                            → an ordinary short answer

   Model discovery answers normally, so the route reaches the model call itself and the
   chat deadline is the only thing that can end the turn.
*/
"use strict";

const SLOW = "SLOW-UPSTREAM";
/* never settles and ignores the abort signal: the worst case the guard exists for */
const hang = () => new Promise(() => {});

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
    json: async () => ({ choices: [{ message: { content: text } }], usage: { total_tokens: 12 } }),
    text: async () => ""
  };
}

globalThis.fetch = async function (url, opts) {
  const u = String(typeof url === "string" ? url : (url && url.url) || "");
  const body = String((opts && opts.body) || "");
  const slow = body.indexOf(SLOW) >= 0;

  if (/\/models(\?|$)/.test(u) || u.includes("/v1beta/models")) {
    return { ok: true, status: 200, json: async () => ({ data: [{ id: "openai/gpt-oss-120b" }], models: [] }), text: async () => "" };
  }
  if (u.includes("api.groq.com/openai/v1/chat/completions")) {
    if (slow) return hang();
    return chat("Main AURA hoon. Yeh ek chhota seedha jawab hai.");
  }
  if (u.includes(":generateContent")) {
    if (slow) return hang();
    return gemini("Main AURA hoon. Yeh ek chhota seedha jawab hai.");
  }
  if ((() => { try { return new URL(u).hostname === "integrate.api.nvidia.com"; } catch (e) { return false; } })()) {
    if (slow) return hang();
    return chat("Main AURA hoon. Yeh ek chhota seedha jawab hai.");
  }
  /* search, page reads and everything else are down: grounding must fail open fast */
  throw new Error("offline stub: " + u.slice(0, 60));
};
