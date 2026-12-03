/* ============================================================
   AURA Claude lane — the reserve brain.

   Why it exists: the public chat runs on a Groq key pool. When every key is
   cooling or drained the answer today is a 429 "out of tokens"; a vision
   question with no Gemini key is an "IGNORE". Claude covers both gaps, so a
   hard question still gets answered and the co-pilot still has an eye.

   The key lives in the hosting dashboard (ANTHROPIC_API_KEY), never in this
   repo and never in the browser. This module only ever reads process.env.
   ============================================================ */
const KEY = String(process.env.ANTHROPIC_API_KEY || "").trim();
/* an unscoped key is refused by the API until the workspace is named */
const WORKSPACE = String(process.env.ANTHROPIC_WORKSPACE_ID || "").trim();
const MODEL = String(process.env.CLAUDE_MODEL || "claude-sonnet-4-5").trim();
/* tried in order only when the configured id is rejected as unknown */
const FALLBACK_MODELS = ["claude-sonnet-4-5", "claude-3-7-sonnet-latest", "claude-3-5-sonnet-latest"];
const API = "https://api.anthropic.com/v1/messages";

const stats = { calls: 0, ok: 0, fail: 0, vision: 0, lastMs: 0, lastErr: "", model: "" };

function available() { return !!KEY; }
function status() {
  return { available: !!KEY, workspace: !!WORKSPACE, model: stats.model || MODEL, calls: stats.calls, ok: stats.ok, fail: stats.fail, vision: stats.vision, lastMs: stats.lastMs, lastErr: stats.lastErr };
}

function headers() {
  const h = { "x-api-key": KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" };
  if (WORKSPACE) h["anthropic-workspace-id"] = WORKSPACE;
  return h;
}

/* OpenAI-shaped messages in, Anthropic-shaped body out. Consecutive same-role
   turns are merged because this API rejects two user messages in a row. */
function split(messages) {
  const system = [];
  const out = [];
  for (const m of messages || []) {
    if (!m || !m.content) continue;
    const role = m.role === "assistant" ? "assistant" : "user";
    if (m.role === "system") {
      if (typeof m.content === "string") system.push(m.content);
      continue;
    }
    let blocks;
    if (Array.isArray(m.content)) {
      blocks = m.content.map((part) => {
        if (part && part.type === "text") return { type: "text", text: String(part.text || "") };
        if (part && part.type === "image_url") {
          const url = String((part.image_url && part.image_url.url) || part.image_url || "");
          const mt = url.match(/^data:([^;]+);base64,(.*)$/);
          if (mt) return { type: "image", source: { type: "base64", media_type: mt[1], data: mt[2] } };
          if (/^https?:\/\//i.test(url)) return { type: "image", source: { type: "url", url } };
        }
        return null;
      }).filter(Boolean);
    } else {
      blocks = [{ type: "text", text: String(m.content) }];
    }
    if (!blocks.length) continue;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content = last.content.concat(blocks);
    else out.push({ role, content: blocks });
  }
  /* the API needs the conversation to open with the user */
  while (out.length && out[0].role !== "user") out.shift();
  return { system: system.join("\n\n").slice(0, 12000), messages: out };
}

async function call(body, ms) {
  const r = await fetch(API, { method: "POST", headers: headers(), body: JSON.stringify(body), signal: AbortSignal.timeout(ms || 60000) });
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
  return { ok: r.ok, status: r.status, json, text };
}

function readText(json) {
  const blocks = (json && json.content) || [];
  const out = blocks.filter((b) => b && b.type === "text").map((b) => String(b.text || "")).join("").trim();
  return out || "";
}

async function ask(messages, opts) {
  if (!KEY) return null;
  const o = opts || {};
  const part = split(messages);
  if (!part.messages.length) return null;
  const models = [...new Set([MODEL, ...FALLBACK_MODELS])];
  const started = Date.now();
  stats.calls++;
  for (const model of models) {
    const body = {
      model,
      max_tokens: Math.min(Math.max(Number(o.maxTok) || 1200, 64), 4000),
      temperature: typeof o.temperature === "number" ? Math.min(Math.max(o.temperature, 0), 1) : 0.6,
      messages: part.messages
    };
    if (part.system) body.system = part.system;
    try {
      const r = await call(body, o.timeoutMs);
      if (r.ok) {
        const text = readText(r.json);
        if (text) {
          stats.ok++; stats.lastMs = Date.now() - started; stats.model = model; stats.lastErr = "";
          return text;
        }
        stats.fail++; stats.lastErr = "empty answer";
        continue;
      }
      const err = (r.json && r.json.error) || {};
      stats.lastErr = String(err.message || r.text || ("HTTP " + r.status)).slice(0, 180);
      /* a bad key or a missing workspace will not fix itself on another model */
      if (r.status === 401 || r.status === 403 || /workspace/i.test(stats.lastErr)) break;
      /* an unknown model id is the one case worth retrying */
      if (r.status === 404 || /model/i.test(String(err.type || ""))) continue;
      break;
    } catch (e) {
      stats.fail++; stats.lastErr = String((e && e.message) || e).slice(0, 180);
      break;
    }
  }
  stats.fail++;
  return null;
}

async function vision(image, question, opts) {
  if (!KEY || !image) return null;
  stats.vision++;
  const messages = [{
    role: "user",
    content: [
      { type: "text", text: String(question || "What is in this picture? Answer in 3 short lines.").slice(0, 1200) },
      { type: "image_url", image_url: { url: String(image) } }
    ]
  }];
  return ask(messages, Object.assign({ maxTok: 700, temperature: 0.3 }, opts || {}));
}

module.exports = { available, status, ask, vision, stats, MODEL };
