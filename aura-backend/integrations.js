const { dbg } = require("./debug");
/* ============================================================
   AURA integrations — the normal user's own Connections page.

   Every provider here is VERIFIED with the credential the user pastes:
   the server makes one real read call and only then says "connected".
   Nothing is ever shown as connected because a row exists.

   Providers that can only be connected with an OAuth app (Gmail, Drive,
   Calendar, Outlook, Teams, Discord) report `auth: "oauth"` and an honest
   "needs OAuth setup" state instead — no fake connections.

   Tokens are encrypted at rest (AES-256-GCM) and never returned to the
   browser: /api/integrations answers with a masked account label only.
   ============================================================ */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const DATA_DIR = process.env.INTEGRATIONS_DIR || path.join(__dirname, ".data");
const STORE = process.env.INTEGRATIONS_FILE || path.join(DATA_DIR, "integrations.json");
const KEYFILE = path.join(DATA_DIR, "integrations.key");

/* ---------------- rate limit ----------------
   `connect` makes a real outbound call with a credential the browser supplied, so an
   unlimited route would let anyone use AURA as a token-guessing oracle and as a
   traffic source. 30 attempts a minute per address is far above normal use (a person
   connects a handful of apps) and cheap to hold in memory. */
const HITS = new Map();
function addr(req) {
  const fwd = String((req.headers && req.headers["x-forwarded-for"]) || "").split(",")[0].trim();
  return fwd || (req.socket && req.socket.remoteAddress) || "anon";
}
function tooMany(key, max) {
  const now = Date.now();
  const win = 60000;
  const arr = (HITS.get(key) || []).filter((t) => now - t < win);
  arr.push(now);
  HITS.set(key, arr);
  if (HITS.size > 4000) { for (const [k, v] of HITS) if (!v.some((t) => now - t < win)) HITS.delete(k); }
  return arr.length > max;
}

/* ---------------- encryption ---------------- */
function key() {
  const env = String(process.env.INTEGRATIONS_KEY || "").trim();
  if (/^[0-9a-f]{64}$/i.test(env)) return Buffer.from(env, "hex");
  try {
    const raw = fs.readFileSync(KEYFILE, "utf8").trim();
    if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, "hex");
  } catch (e) { dbg(e); }
  const fresh = crypto.randomBytes(32);
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(KEYFILE, fresh.toString("hex"), { mode: 0o600 });
  } catch (e) { /* read-only disk: the key lives in memory for this boot */ }
  return fresh;
}
const KEY = key();

function seal(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return { v: 1, iv: iv.toString("hex"), tag: c.getAuthTag().toString("hex"), body: body.toString("base64") };
}
function open(box) {
  if (!box || box.v !== 1) return null;
  try {
    const d = crypto.createDecipheriv("aes-256-gcm", KEY, Buffer.from(box.iv, "hex"));
    d.setAuthTag(Buffer.from(box.tag, "hex"));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(box.body, "base64")), d.final()]).toString("utf8"));
  } catch (e) { return null; }
}

/* ---------------- store (one bucket per device owner) ---------------- */
let db = null;
function load() {
  if (db) return db;
  db = {};
  try {
    const raw = JSON.parse(fs.readFileSync(STORE, "utf8"));
    if (raw && typeof raw === "object") db = raw;
  } catch (e) { /* first boot */ }
  return db;
}
function save() {
  try {
    fs.mkdirSync(path.dirname(STORE), { recursive: true });
    fs.writeFileSync(STORE, JSON.stringify(load()), { mode: 0o600 });
  } catch (e) { /* ephemeral disk: this boot keeps them in memory */ }
}
function bucket(uid) {
  const all = load();
  if (!owns(all, uid)) all[uid] = {};
  return all[uid];
}

/* ---------------- one real call per provider ---------------- */
const UA = "AURA-Integrations/1.0";
async function get(url, headers) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(url, { headers: Object.assign({ "User-Agent": UA, Accept: "application/json" }, headers), signal: ctl.signal });
    const text = await r.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
    return { ok: r.ok, status: r.status, json, text };
  } finally { clearTimeout(t); }
}
async function post(url, headers, body) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: Object.assign({ "User-Agent": UA, Accept: "application/json", "Content-Type": "application/json" }, headers),
      body: JSON.stringify(body || {}),
      signal: ctl.signal
    });
    const text = await r.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
    return { ok: r.ok, status: r.status, json, text };
  } finally { clearTimeout(t); }
}
function clean(v, max) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max || 80); }
/* user-supplied keys index plain objects: check own properties only, so "__proto__" or
   "constructor" can never walk the prototype chain (CodeQL js/prototype-pollution) */
function owns(obj, k) { return !!obj && Object.prototype.hasOwnProperty.call(obj, k); }
/* read a Bearer token without a backtracking regex */
function bearer(req) {
  const raw = String((req.headers && req.headers["authorization"]) || "");
  return /^Bearer[ \t]/i.test(raw) ? raw.slice(7).trim() : "";
}
function need(v, label) { if (!clean(v)) throw new Error(label + " is required"); return clean(v, 400); }

/* each verifier returns the account label it read back */
const VERIFY = {
  async github(f) {
    const token = need(f.token, "Personal access token");
    const r = await get("https://api.github.com/user", { Authorization: "Bearer " + token });
    if (!r.ok || !r.json || !r.json.login) throw new Error(r.status === 401 ? "GitHub rejected that token" : "GitHub did not confirm the account");
    return "@" + r.json.login;
  },
  async notion(f) {
    const token = need(f.token, "Integration token");
    const r = await get("https://api.notion.com/v1/users/me", { Authorization: "Bearer " + token, "Notion-Version": "2022-06-28" });
    if (!r.ok || !r.json) throw new Error(r.status === 401 ? "Notion rejected that token" : "Notion did not confirm the workspace");
    const ws = (r.json.bot && r.json.bot.owner && r.json.bot.owner.workspace_name) || r.json.name || "workspace";
    return clean(ws, 60);
  },
  async slack(f) {
    const token = need(f.token, "Bot or user token");
    const r = await post("https://slack.com/api/auth.test", { Authorization: "Bearer " + token }, {});
    if (!r.json || !r.json.ok) throw new Error((r.json && r.json.error) ? "Slack says: " + clean(r.json.error) : "Slack did not confirm the workspace");
    return clean((r.json.team || "workspace") + (r.json.user ? " · " + r.json.user : ""), 60);
  },
  async linear(f) {
    const token = need(f.token, "Personal API key");
    const r = await post("https://api.linear.app/graphql", { Authorization: token }, { query: "{ viewer { name email } }" });
    const v = r.json && r.json.data && r.json.data.viewer;
    if (!v) throw new Error(r.status === 401 ? "Linear rejected that key" : "Linear did not confirm the account");
    return clean(v.name || v.email || "workspace", 60);
  },
  async sentry(f) {
    const token = need(f.token, "Auth token");
    const r = await get("https://sentry.io/api/0/organizations/", { Authorization: "Bearer " + token });
    if (!r.ok || !Array.isArray(r.json)) throw new Error(r.status === 401 ? "Sentry rejected that token" : "Sentry did not confirm the account");
    return r.json.length + " organization" + (r.json.length === 1 ? "" : "s");
  },
  async supabase(f) {
    const url = need(f.url, "Project URL");
    const key = need(f.key, "Anon or service key");
    if (!/^https?:\/\/[a-z0-9.-]+/i.test(url)) throw new Error("Project URL must start with https://");
    const r = await get(url.replace(/\/+$/, "") + "/rest/v1/", { apikey: key, Authorization: "Bearer " + key });
    if (r.status === 401 || r.status === 403) throw new Error("Supabase rejected that key");
    if (!r.ok && r.status !== 200) throw new Error("Supabase answered HTTP " + r.status);
    return clean(url.replace(/^https?:\/\//, "").replace(/\/+$/, ""), 60);
  },
  async vercel(f) {
    const token = need(f.token, "Access token");
    const r = await get("https://api.vercel.com/v2/user", { Authorization: "Bearer " + token });
    const u = r.json && r.json.user;
    if (!u) throw new Error(r.status === 403 || r.status === 401 ? "Vercel rejected that token" : "Vercel did not confirm the account");
    return clean(u.username || u.email || "account", 60);
  },
  async posthog(f) {
    const host = clean(f.host || "https://us.posthog.com", 120).replace(/\/+$/, "");
    const key = need(f.key, "Personal API key");
    const r = await get(host + "/api/users/@me/", { Authorization: "Bearer " + key });
    const u = r.json;
    if (!r.ok || !u) throw new Error(r.status === 401 ? "PostHog rejected that key" : "PostHog did not confirm the account");
    return clean(u.email || u.first_name || "account", 60);
  }
};

/* ---------------- catalog ---------------- */
const ICON = "letter"; /* the page draws brand tiles itself */
const CATALOG = [
  { id: "gmail", mark: "M", name: "Gmail", group: "popular", auth: "oauth", icon: "gmail", color: "#ea4335",
    blurb: "Read mail, draft replies, send as you", scopes: "gmail.readonly, gmail.send" },
  { id: "gdrive", mark: "D", name: "Google Drive", group: "popular", auth: "oauth", icon: "drive", color: "#fbbc05",
    blurb: "Find and open files in your Drive", scopes: "drive.readonly" },
  { id: "gcal", mark: "31", name: "Google Calendar", group: "popular", auth: "oauth", icon: "gcal", color: "#4285f4",
    blurb: "See your day, create events", scopes: "calendar" },
  { id: "github", mark: "GH", name: "GitHub", group: "popular", auth: "token", icon: "github", color: "#e6edf3",
    blurb: "Repos, issues and pull requests", fields: [{ key: "token", label: "Personal access token", placeholder: "ghp_…", type: "password" }],
    help: "github.com/settings/tokens — a read-only token is enough" },
  { id: "slack", mark: "S", name: "Slack", group: "popular", auth: "token", icon: "slack", color: "#36c5f0",
    blurb: "Post updates to a channel", fields: [{ key: "token", label: "Bot or user token", placeholder: "xoxb-…", type: "password" }],
    help: "api.slack.com/apps → OAuth & Permissions → Bot User OAuth Token" },
  { id: "notion", mark: "N", name: "Notion", group: "popular", auth: "token", icon: "notion", color: "#e6edf3",
    blurb: "Search pages, append notes", fields: [{ key: "token", label: "Integration token", placeholder: "secret_… / ntn_…", type: "password" }],
    help: "notion.so/profile/integrations → create an integration, copy the secret" },
  { id: "linear", mark: "L", name: "Linear", group: "popular", auth: "token", icon: "linear", color: "#8ab4ff",
    blurb: "Issues assigned to you", fields: [{ key: "token", label: "Personal API key", placeholder: "lin_api_…", type: "password" }],
    help: "Linear → Settings → API → Personal API keys" },

  { id: "sentry", mark: "S", name: "Sentry", group: "dev", auth: "token", icon: "sentry", color: "#b48cff",
    blurb: "Errors and releases", fields: [{ key: "token", label: "Auth token", placeholder: "sntrys_…", type: "password" }],
    help: "Sentry → Settings → Auth Tokens (org:read is enough)" },
  { id: "supabase", mark: "SB", name: "Supabase", group: "dev", auth: "token", icon: "supabase", color: "#3ecf8e",
    blurb: "Tables and rows of a project",
    fields: [{ key: "url", label: "Project URL", placeholder: "https://xyz.supabase.co", type: "text" },
             { key: "key", label: "Anon / service key", placeholder: "eyJ…", type: "password" }],
    help: "Supabase → Project Settings → API" },
  { id: "vercel", mark: "V", name: "Vercel", group: "dev", auth: "token", icon: "vercel", color: "#e6edf3",
    blurb: "Deployments and projects", fields: [{ key: "token", label: "Access token", placeholder: "vercel token", type: "password" }],
    help: "vercel.com/account/tokens" },
  { id: "posthog", mark: "P", name: "PostHog", group: "dev", auth: "token", icon: "posthog", color: "#f7a600",
    blurb: "Events, funnels and flags",
    fields: [{ key: "key", label: "Personal API key", placeholder: "phx_…", type: "password" },
             { key: "host", label: "Host (optional)", placeholder: "https://us.posthog.com", type: "text" }],
    help: "PostHog → Settings → Personal API keys" },

  { id: "outlook", mark: "O", name: "Outlook", group: "comms", auth: "oauth", icon: "outlook", color: "#0f6cbd",
    blurb: "Mail and calendar on Microsoft 365", scopes: "Mail.Read, Calendars.Read" },
  { id: "discord", mark: "D", name: "Discord", group: "comms", auth: "oauth", icon: "discord", color: "#5865f2",
    blurb: "Send messages to a server", scopes: "bot, messages.write" },
  { id: "teams", mark: "T", name: "Microsoft Teams", group: "comms", auth: "oauth", icon: "teams", color: "#6264a7",
    blurb: "Channel messages in Teams", scopes: "ChannelMessage.Send" }
];

function publicRow(entry, rec) {
  const row = {
    id: entry.id, mark: entry.mark || entry.name.charAt(0).toUpperCase(), name: entry.name, group: entry.group, icon: entry.icon, color: entry.color,
    blurb: entry.blurb, auth: entry.auth, fields: entry.fields || [], help: entry.help || "", scopes: entry.scopes || "",
    state: "available", account: "", since: ""
  };
  if (entry.auth === "oauth") row.state = "oauth";
  if (rec) { row.state = "connected"; row.account = rec.account || ""; row.since = rec.at || ""; }
  return row;
}

/* ---------------- router ---------------- */
function create(opts) {
  const o = opts || {};
  const express = require("express");
  const router = express.Router();
  const verifyToken = typeof o.verifyToken === "function" ? o.verifyToken : null;
  const deviceKey = (req) => {
    const raw = String(req.headers["x-aura-owner"] || "").trim();
    return /^[A-Za-z0-9_-]{8,64}$/.test(raw) ? raw : "";
  };
  /* A connection belongs to a person, not to a browser. A signed-in request is scoped
     to the verified account (bucket "u:<uid>"); only a request with no session falls
     back to the device key. The uid comes from a token VERIFIED here, never from a
     body or a header the caller can invent. */
  const owner = async (req) => {
    const m = bearer(req);
    if (m && verifyToken) {
      try {
        const who = await verifyToken(m);
        if (who && who.uid) return "u:" + String(who.uid);
      } catch (e) { /* an expired token falls back to the device key */ }
    }
    return deviceKey(req);
  };
  const scopeOf = (uid) => (!uid ? "" : (uid.indexOf("u:") === 0 ? "account" : "device"));

  router.get("/api/integrations", async (req, res) => {
    if (tooMany("g:" + addr(req), 240)) return res.status(429).json({ error: "slow-down" });
    const uid = await owner(req);
    const mine = uid ? (load()[uid] || {}) : {};
    /* Signed in? A connection this browser made BEFORE signing in still lives in the
       device bucket. Show it (marked) instead of pretending it vanished, so the person
       can decide whether to move it. It is never copied silently: see /claim. */
    const dev = deviceKey(req);
    const devMine = (scopeOf(uid) === "account" && dev && dev !== uid) ? (load()[dev] || {}) : {};
    let pending = 0;
    const providers = CATALOG.map((e) => {
      const row = publicRow(e, mine[e.id]);
      const old = devMine[e.id];
      if (row.state !== "connected" && old) {
        row.state = "connected";
        row.account = old.account || "";
        row.since = old.at || "";
        row.pendingMove = true;
        pending++;
      }
      return row;
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, signedIn: !!uid, scope: scopeOf(uid), pendingMove: pending, providers });
  });

  /* Move this browser's device-scoped connections into the signed-in account.
     Safe by construction: the account comes from a token verified here, the source
     bucket comes from this browser's device key, and an entry the account already has
     always wins (the device copy is dropped, never the other way round). Every moved
     entry leaves the device bucket, so a different account on this browser cannot
     inherit it. */
  router.post("/api/integrations/claim", async (req, res) => {
    if (tooMany("p:" + addr(req), 30)) return res.status(429).json({ error: "slow-down", message: "Too many attempts — wait a minute and try again." });
    let uid = "";
    const m = bearer(req);
    if (m && verifyToken) {
      try { const who = await verifyToken(m); if (who && who.uid) uid = "u:" + String(who.uid); } catch (e) { uid = ""; }
    }
    if (!uid) return res.status(401).json({ error: "needs-account", message: "Sign in first — moving connections needs the account they should belong to." });
    const dev = deviceKey(req);
    if (!dev) return res.status(400).json({ error: "no-device", message: "This browser has no device key, so there is nothing to move." });
    if (dev === uid) return res.status(400).json({ error: "same-bucket" });

    const all = load();
    const from = all[dev] || {};
    const to = (all[uid] = all[uid] || {});
    const only = clean(req.body && req.body.id, 40);
    if (only && !owns(from, only)) return res.status(404).json({ error: "not-connected" });
    const moved = [], kept = [], dropped = [];
    for (const id of (only ? [only] : Object.keys(from))) {
      const rec = owns(from, id) ? from[id] : null;
      if (!rec || !CATALOG.some((e) => e.id === id)) { dropped.push(id); delete from[id]; continue; }
      if (owns(to, id)) kept.push(id); else { to[id] = rec; moved.push(id); }
      delete from[id];
    }
    if (!Object.keys(from).length) delete all[dev];
    save();
    res.json({ ok: true, moved, kept, dropped, account: { uid: uid.slice(2) } });
  });

  router.post("/api/integrations/connect", async (req, res) => {
    if (tooMany("p:" + addr(req), 30)) return res.status(429).json({ error: "slow-down", message: "Too many connection attempts — wait a minute and try again." });
    const uid = await owner(req);
    if (!uid) return res.status(401).json({ error: "no-device", message: "Open this page inside AURA so it has a device key." });
    const id = clean(req.body && req.body.id, 40);
    const entry = CATALOG.find((e) => e.id === id);
    if (!entry) return res.status(404).json({ error: "unknown", message: "That app is not in the catalog." });
    if (entry.auth === "oauth") {
      return res.status(409).json({ error: "oauth", message: entry.name + " needs an OAuth app (" + entry.scopes + "). Paste-a-token is not available for it, so AURA will not claim it is connected." });
    }
    const fields = (req.body && req.body.fields) || {};
    let account = "";
    try {
      account = await VERIFY[entry.id](fields);
    } catch (e) {
      return res.status(400).json({ error: "not-verified", message: String(e.message || e).slice(0, 200) });
    }
    const keyId = entry.id;
    const mine = bucket(uid);
    mine[keyId] = { account, at: new Date().toISOString(), secret: seal(fields) };
    save();
    res.json({ ok: true, provider: publicRow(entry, mine[keyId]) });
  });

  router.post("/api/integrations/check", async (req, res) => {
    if (tooMany("p:" + addr(req), 30)) return res.status(429).json({ error: "slow-down", message: "Too many checks — wait a minute and try again." });
    const uid = await owner(req);
    if (!uid) return res.status(401).json({ error: "no-device" });
    const id = clean(req.body && req.body.id, 40);
    const entry = CATALOG.find((e) => e.id === id);
    const mine = uid ? bucket(uid) : {};
    const keyId = entry ? entry.id : "";
    const rec = keyId && owns(mine, keyId) ? mine[keyId] : null;
    if (!entry || !rec) return res.status(404).json({ error: "not-connected" });
    try {
      const fields = open(rec.secret) || {};
      const account = await VERIFY[keyId](fields);
      rec.account = account; rec.at = new Date().toISOString();
      save();
      return res.json({ ok: true, provider: publicRow(entry, rec) });
    } catch (e) {
      return res.status(400).json({ error: "not-verified", message: String(e.message || e).slice(0, 200) });
    }
  });

  router.post("/api/integrations/disconnect", async (req, res) => {
    if (tooMany("p:" + addr(req), 60)) return res.status(429).json({ error: "slow-down" });
    const uid = await owner(req);
    if (!uid) return res.status(401).json({ error: "no-device" });
    const id = clean(req.body && req.body.id, 40);
    const entry = CATALOG.find((e) => e.id === id);
    const keyId = entry ? entry.id : "";
    const mine = bucket(uid);
    if (keyId && owns(mine, keyId)) delete mine[keyId];
    save();
    res.json({ ok: true, provider: entry ? publicRow(entry, null) : null });
  });

  return router;
}

/* privacy: how many apps a bucket holds, and delete the whole bucket */
function count(uid) {
  if (!uid) return 0;
  const mine = load()[uid];
  return mine ? Object.keys(mine).length : 0;
}
function wipe(uid) {
  if (!uid) return 0;
  const all = load();
  const n = all[uid] ? Object.keys(all[uid]).length : 0;
  if (all[uid]) { delete all[uid]; save(); }
  return n;
}

module.exports = { create, CATALOG, VERIFY, seal, open, count, wipe };
