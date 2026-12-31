const { dbg } = require("./debug");
/* ================= AURA CONTROL ROOM — server-side admin ====================
   One page the owner opens at /admin to see and steer the whole app: the key bank,
   the quantum lane, search, push, accounts, recent crashes, and a self-check that
   proves each lane answers before a user finds out the hard way.

   Security is the point of this file, so it is written the boring way:

     • the password is never stored in the repo — only as a scrypt hash in the
       service environment (ADMIN_PASSWORD_HASH, made by admin-hash.js); a plain
       ADMIN_PASSWORD of 12+ chars is accepted and hashed in memory at boot, so
       setup is one variable, and it is never written anywhere;
     • a successful login mints a 32-byte random session id kept in THIS process
       and sent as an HttpOnly, SameSite=Strict cookie — JavaScript on the page
       cannot read it, so an injected script cannot steal it;
     • every state-changing call needs the session's CSRF token in a header AND
       a same-origin Origin header, so another site cannot drive the console;
     • logins are throttled per IP (5 failures, then exponential lockout), failed
       attempts answer one generic message, and password comparison is constant
       time, so neither the password nor the username can be probed;
     • every response is Cache-Control: no-store, and the page ships a strict CSP
       with a per-request nonce;
     • the console only ever reports presence and masked labels — never a key,
       never a hash, never a token.

   Nothing here is a second source of truth: the console renders what the server
   already knows (see the getters passed in by server.js), so it cannot drift.
   ========================================================================== */
"use strict";

const crypto = require("crypto");
const express = require("express");
const PAGE = require("./admin-ui");

const COOKIE = "aura_admin";
const SESSION_TTL = 8 * 60 * 60 * 1000;   /* absolute: sign in again after 8h */
const IDLE_TTL = 30 * 60 * 1000;          /* or after 30 quiet minutes */
const MAX_FAILS = 5;
const FAIL_WINDOW = 15 * 60 * 1000;
const AUDIT_MAX = 100;

/* ---------- password hashing (scrypt, per-password salt) ---------- */
function hashPassword(password, salt) {
  const s = salt || crypto.randomBytes(16).toString("hex");
  const key = crypto.scryptSync(String(password), s, 32, { N: 16384, r: 8, p: 1 });
  return "scrypt$" + s + "$" + key.toString("hex");
}

function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  let want;
  try { want = Buffer.from(parts[2], "hex"); } catch (e) { return false; }
  if (want.length !== 32) return false;
  let got;
  try { got = crypto.scryptSync(String(password || ""), parts[1], 32, { N: 16384, r: 8, p: 1 }); }
  catch (e) { return false; }
  return crypto.timingSafeEqual(got, want);
}

/* equal-length compare for names/tokens: hashing both sides removes the length
   leak that makes timingSafeEqual throw */
function safeEqual(a, b) {
  const A = crypto.createHash("sha256").update(String(a == null ? "" : a)).digest();
  const B = crypto.createHash("sha256").update(String(b == null ? "" : b)).digest();
  return crypto.timingSafeEqual(A, B);
}

/* ---------- configuration, read once at boot ---------- */
function readConfig(env) {
  const user = String((env && env.ADMIN_USER) || "owner").trim().slice(0, 60) || "owner";
  const hash = String((env && env.ADMIN_PASSWORD_HASH) || "").trim();
  const plain = String((env && env.ADMIN_PASSWORD) || "");
  const cfg = { user, stored: "", source: "none", error: "", configured: false };
  if (hash) {
    if (/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(hash)) { cfg.stored = hash; cfg.source = "hash"; }
    else cfg.error = "ADMIN_PASSWORD_HASH is not a hash this server wrote — make one with: node admin-hash.js '<password>'";
  } else if (plain) {
    if (plain.length < 12) cfg.error = "ADMIN_PASSWORD is shorter than 12 characters — use a longer one (or ADMIN_PASSWORD_HASH).";
    else { cfg.stored = hashPassword(plain); cfg.source = "env"; }
  }
  cfg.configured = !!cfg.stored;
  if (!cfg.configured && !cfg.error) cfg.error = "No admin password is set on this service. Add ADMIN_PASSWORD_HASH (preferred) or ADMIN_PASSWORD (12+ characters) in the hosting dashboard, then redeploy.";
  return cfg;
}

/* ---------- sessions: one map, absolute + idle expiry ---------- */
function createSessions() {
  const map = new Map();
  return {
    create(user, now) {
      const t = now || Date.now();
      const id = crypto.randomBytes(32).toString("hex");
      const csrf = crypto.randomBytes(32).toString("hex");
      map.set(id, { user, csrf, created: t, seen: t });
      if (map.size > 64) {
        const oldest = [...map.entries()].sort((a, b) => a[1].seen - b[1].seen)[0];
        if (oldest) map.delete(oldest[0]);
      }
      return { id, csrf, expires: t + SESSION_TTL };
    },
    get(id, now) {
      const t = now || Date.now();
      const s = id ? map.get(id) : null;
      if (!s) return null;
      if (t - s.created > SESSION_TTL || t - s.seen > IDLE_TTL) { map.delete(id); return null; }
      s.seen = t;
      return s;
    },
    destroy(id) { if (id) map.delete(id); },
    size() { return map.size; }
  };
}

/* ---------- login throttle: N failures per window, then a doubling lockout ---------- */
function createThrottle() {
  const map = new Map();
  return {
    check(ip, now) {
      const t = now || Date.now();
      const r = map.get(ip);
      if (r && r.until > t) return { blocked: true, retryAfter: Math.ceil((r.until - t) / 1000) };
      return { blocked: false, retryAfter: 0 };
    },
    fail(ip, now) {
      const t = now || Date.now();
      const r = map.get(ip) || { n: 0, first: t, until: 0 };
      if (t - r.first > FAIL_WINDOW) { r.n = 0; r.first = t; }
      r.n++;
      if (r.n >= MAX_FAILS) r.until = t + Math.min(60 * 60 * 1000, FAIL_WINDOW * Math.pow(2, r.n - MAX_FAILS));
      map.set(ip, r);
      return r;
    },
    reset(ip) { map.delete(ip); },
    state(ip, now) {
      const t = now || Date.now();
      const r = map.get(ip);
      if (!r || (r.first && t - r.first > FAIL_WINDOW && r.until <= t)) return { fails: 0, blockedFor: 0 };
      return { fails: r.n, blockedFor: Math.max(0, Math.ceil((r.until - t) / 1000)) };
    }
  };
}

/* ---------- cookies ---------- */
function readCookie(header, name) {
  const raw = String(header || "");
  const parts = raw.split(";");
  for (const p of parts) {
    const i = p.indexOf("=");
    if (i < 0) continue;
    if (p.slice(0, i).trim() === name) return decodeURIComponent(p.slice(i + 1).trim());
  }
  return "";
}

function cookieHeader(req, value, maxAge) {
  const secure = req.secure || String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
  return COOKIE + "=" + encodeURIComponent(value) + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + maxAge + (secure ? "; Secure" : "");
}

/* a mutation is only trusted when the browser says it came from this host */
function sameOrigin(req) {
  const origin = String(req.headers.origin || "");
  if (!origin) return false;
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "");
  try { return new URL(origin).host === host; } catch (e) { return false; }
}

/* ---------- the router ---------- */
function create(opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const cfg = readConfig(env);
  const sessions = createSessions();
  const throttle = createThrottle();
  const auditLog = [];
  const build = typeof o.build === "function" ? o.build : () => "";
  const overview = typeof o.overview === "function" ? o.overview : () => ({});
  const integrations = typeof o.integrations === "function" ? o.integrations : () => [];
  const attention = typeof o.attention === "function" ? o.attention : () => [];
  const selfcheck = typeof o.selfcheck === "function" ? o.selfcheck : async () => [];
  const crashes = typeof o.crashes === "function" ? o.crashes : () => [];
  const people = typeof o.people === "function" ? o.people : null;
  /* BOT DESK — the maintenance crew board. `squad` returns the board, `squadRun`
     performs one button action (scan / fix / publish / enable / disable). Both are
     optional so the room still works on a service with no autopilot wired. */
  const squad = typeof o.squad === "function" ? o.squad : null;
  const squadRun = typeof o.squadRun === "function" ? o.squadRun : null;
  /* the owner's own Firebase id token — the same one AURA stores after Google sign-in.
     This is the reason the room no longer needs ADMIN_PASSWORD_HASH at all. */
  const verifyToken = typeof o.verifyToken === "function" ? o.verifyToken : null;
  const ownerUids = String(env.MAKER_UIDS || "").split(",").map(s => s.trim()).filter(Boolean);
  function isOwner(who) {
    if (!who || !who.uid) return false;
    if (ownerUids.indexOf(String(who.uid)) !== -1) return true;
    return /^(maker|ceo|owner|admin)$/i.test(String(who.role || ""));
  }

  const router = express.Router();

  function audit(req, action, outcome, extra) {
    auditLog.push({
      at: new Date().toISOString(),
      ip: String((req && req.ip) || "?").slice(0, 60),
      action: String(action || "").slice(0, 40),
      outcome: String(outcome || "").slice(0, 60),
      note: extra ? String(extra).slice(0, 120) : ""
    });
    while (auditLog.length > AUDIT_MAX) auditLog.shift();
  }

  function guards(opts2) {
    const mutating = !!(opts2 && opts2.mutating);
    return (req, res, next) => {
      const s = sessions.get(readCookie(req.headers.cookie, COOKIE));
      if (!s) return res.status(401).json({ error: "Sign in to use the control room." });
      if (mutating) {
        if (!sameOrigin(req)) { audit(req, req.path, "blocked-origin"); return res.status(403).json({ error: "Cross-origin request refused." }); }
        if (!safeEqual(req.headers["x-aura-csrf"], s.csrf)) { audit(req, req.path, "stale-csrf"); return res.status(403).json({ error: "This page is stale — reload and try again." }); }
      }
      req.admin = s;
      res.setHeader("Cache-Control", "no-store");
      next();
    };
  }

  function safe(fn, fallback) {
    try { return fn(); } catch (e) { return typeof fallback === "function" ? fallback(e) : fallback; }
  }

  /* ---- the page ---- */
  router.get("/admin", (req, res) => {
    const nonce = crypto.randomBytes(16).toString("base64");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy",
      "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'nonce-" + nonce + "'; " +
      "img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    res.type("html").send(PAGE.page({ nonce, build: safe(build, ""), tokenLogin: !!verifyToken }));
  });

  /* ---- setup state, before sign-in ---- */
  router.get("/api/admin/config-status", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      configured: cfg.configured,
      token: !!verifyToken,
      source: cfg.source,
      user: cfg.configured ? cfg.user : null,
      problem: cfg.configured ? null : cfg.error,
      session: { hours: SESSION_TTL / 3600000, idleMinutes: IDLE_TTL / 60000 }
    });
  });

  /* ---- sign in ---- */
  router.post("/api/admin/login", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const ip = String(req.ip || "?");
    if (!cfg.configured) {
      return res.status(503).json({ error: "Control room is not configured yet.", detail: cfg.error });
    }
    if (!sameOrigin(req)) { audit(req, "login", "blocked-origin"); return res.status(403).json({ error: "Cross-origin request refused." }); }
    const gate = throttle.check(ip);
    if (gate.blocked) {
      audit(req, "login", "throttled");
      res.setHeader("Retry-After", String(gate.retryAfter));
      return res.status(429).json({ error: "Too many attempts. Try again in " + Math.max(1, Math.ceil(gate.retryAfter / 60)) + " minute(s)." });
    }
    const user = String((req.body || {}).user || "").slice(0, 80);
    const pass = String((req.body || {}).password || "").slice(0, 200);
    const okUser = safeEqual(user, cfg.user);
    const okPass = verifyPassword(pass, cfg.stored);
    if (!okUser || !okPass) {
      const r = throttle.fail(ip);
      audit(req, "login", "failed", r.n + " fail(s) from this address");
      return res.status(401).json({ error: "Wrong name or password." });
    }
    throttle.reset(ip);
    const s = sessions.create(cfg.user);
    res.setHeader("Set-Cookie", cookieHeader(req, s.id, Math.floor(SESSION_TTL / 1000)));
    audit(req, "login", "ok");
    res.json({ ok: true, user: cfg.user, csrf: s.csrf, expires: s.expires, idleMinutes: IDLE_TTL / 60000 });
  });

  /* ---- sign in with the AURA account (no password needed) ----
     AURA's Admin tab opens /admin#t=<id token>. The page posts it here, this route
     verifies it with Firebase and checks the owner list, and only then sets the same
     HttpOnly session the password path uses. Nothing about the token is stored. */
  router.post("/api/admin/login-token", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!verifyToken) {
      return res.status(503).json({ error: "Account sign-in is not available on this service.", detail: cfg.error });
    }
    if (!sameOrigin(req)) { audit(req, "login-token", "blocked-origin"); return res.status(403).json({ error: "Cross-origin request refused." }); }
    const ip = String(req.ip || "?");
    const gate = throttle.check(ip);
    if (gate.blocked) {
      audit(req, "login-token", "throttled");
      res.setHeader("Retry-After", String(gate.retryAfter));
      return res.status(429).json({ error: "Too many attempts. Try again in " + Math.max(1, Math.ceil(gate.retryAfter / 60)) + " minute(s)." });
    }
    const idToken = String((req.body || {}).idToken || "").slice(0, 4096);
    if (!idToken) return res.status(400).json({ error: "Sign in to AURA first, then open this room from Settings → Admin." });
    let who = null;
    try { who = await verifyToken(idToken); } catch (e) { who = null; }
    if (!who) {
      throttle.fail(ip);
      audit(req, "login-token", "bad-token");
      return res.status(401).json({ error: "That sign-in could not be verified. Sign in to AURA again and reopen the Control room." });
    }
    if (!isOwner(who)) {
      audit(req, "login-token", "not-owner", who.email || who.uid || "");
      return res.status(403).json({ error: "This account (" + (who.email || who.uid) + ") is not on the owner list." });
    }
    throttle.reset(ip);
    const name = String(who.email || who.uid || "owner").slice(0, 60);
    const s = sessions.create(name);
    res.setHeader("Set-Cookie", cookieHeader(req, s.id, Math.floor(SESSION_TTL / 1000)));
    audit(req, "login-token", "ok", name);
    res.json({ ok: true, user: name, csrf: s.csrf, expires: s.expires, idleMinutes: IDLE_TTL / 60000 });
  });

  /* ---- sign out ---- */
  router.post("/api/admin/logout", guards({ mutating: true }), (req, res) => {
    sessions.destroy(readCookie(req.headers.cookie, COOKIE));
    res.setHeader("Set-Cookie", cookieHeader(req, "", 0));
    audit(req, "logout", "ok");
    res.json({ ok: true });
  });

  /* ---- who am I ---- */
  router.get("/api/admin/session", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const s = sessions.get(readCookie(req.headers.cookie, COOKIE));
    if (!s) return res.json({ ok: true, signedIn: false });
    res.json({ ok: true, signedIn: true, user: s.user, csrf: s.csrf, idleMinutes: IDLE_TTL / 60000, sessions: sessions.size() });
  });

  /* ---- the dashboard ---- */
  router.get("/api/admin/overview", guards(), async (req, res) => {
    let ov = {};
    try { ov = safe(overview, {}); } catch (e) { ov = {}; }
    /* the registry makes the dashboard about people rather than about keys; a read
       failure must not take the whole overview down, so it degrades to "unavailable" */
    let ppl = { available: false, users: [], note: "no registry callback" };
    if (people) { try { ppl = await people(); } catch (e) { ppl = { available: false, users: [], note: String((e && e.message) || e).slice(0, 120) }; } }
    /* the crew summary rides the same read as the dashboard, so the Overview tab
       can show open bugs without a second round trip */
    let board = null;
    if (squad) { try { board = await squad(); } catch (e) { board = null; } }
    res.json({
      ok: true,
      at: new Date().toISOString(),
      build: safe(build, ""),
      overview: ov,
      people: ppl,
      squad: board,
      attention: safe(attention, []),
      sessions: sessions.size()
    });
  });

  router.get("/api/admin/people", guards(), async (req, res) => {
    if (!people) return res.json({ ok: true, available: false, users: [], note: "no registry callback" });
    try {
      const p = await people();
      res.json(Object.assign({ ok: true, at: new Date().toISOString() }, p));
    } catch (e) {
      res.json({ ok: true, available: false, users: [], note: String((e && e.message) || e).slice(0, 120) });
    }
  });

  /* ---- bot desk: what the crew sees, and the buttons that make it work ---- */
  const SQUAD_ACTIONS = ["scan", "fix", "publish", "enable", "disable"];

  router.get("/api/admin/squad", guards(), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!squad) return res.json({ ok: true, available: false, note: "the autopilot is not wired on this service" });
    try { res.json(Object.assign({ ok: true, available: true }, await squad())); }
    catch (e) { res.status(502).json({ ok: false, error: String((e && e.message) || e).slice(0, 160) }); }
  });

  router.post("/api/admin/squad/run", guards({ mutating: true }), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const action = String((req.body || {}).action || "").toLowerCase();
    if (SQUAD_ACTIONS.indexOf(action) === -1) {
      audit(req, "squad", "bad-action", action.slice(0, 40));
      return res.status(400).json({ ok: false, error: "Unknown action." });
    }
    if (!squadRun) return res.status(503).json({ ok: false, error: "The autopilot is not wired on this service." });
    try {
      const out = (await squadRun(action)) || {};
      audit(req, "squad-" + action, out.ok === false ? "problems" : "ok", String(out.detail || out.skipped || out.error || "").slice(0, 100));
      /* answer with the board the action just produced, so the page never re-renders
         from a state older than the work it is reporting */
      let board = null;
      if (squad) { try { board = await squad(); } catch (e) { board = null; } }
      res.json(Object.assign({ at: new Date().toISOString(), ok: true }, out, { board: board }));
    } catch (e) {
      audit(req, "squad-" + action, "failed", String((e && e.message) || e).slice(0, 100));
      res.status(502).json({ ok: false, error: String((e && e.message) || e).slice(0, 160) });
    }
  });

  router.get("/api/admin/integrations", guards(), (req, res) => {
    res.json({ ok: true, at: new Date().toISOString(), rows: safe(integrations, []) });
  });

  router.get("/api/admin/logs", guards(), (req, res) => {
    const crashesList = safe(crashes, []);
    res.json({
      ok: true,
      audit: auditLog.slice(-60).reverse(),
      crashes: (Array.isArray(crashesList) ? crashesList : []).slice(-20).reverse(),
      throttle: throttle.state(String(req.ip || "?"))
    });
  });

  router.post("/api/admin/selfcheck", guards({ mutating: true }), async (req, res) => {
    const started = Date.now();
    let results = [];
    try {
      const out = await selfcheck();
      results = Array.isArray(out) ? out : [];
    } catch (e) {
      results = [{ id: "selfcheck", name: "Self check", ok: false, detail: "the check itself failed: " + String((e && e.message) || e).slice(0, 120) }];
    }
    results = results.map(r => ({
      id: String(r.id || "").slice(0, 40),
      name: String(r.name || r.id || "").slice(0, 80),
      ok: !!r.ok,
      detail: String(r.detail == null ? "" : r.detail).slice(0, 200),
      ms: Number(r.ms) >= 0 ? Math.round(Number(r.ms)) : undefined
    }));
    audit(req, "selfcheck", results.every(r => r.ok) ? "all-pass" : "problems", results.filter(r => !r.ok).map(r => r.id).join(","));
    res.json({ ok: true, at: new Date().toISOString(), ms: Date.now() - started, results });
  });

  /* a plain GET on an API path should read as an API answer, not the page */
  /* regex path so both express 4 and express 5 accept it ("*" alone is rejected by express 5) */
  router.all(/^\/api\/admin\/.*/, (req, res) => res.status(404).json({ error: "No such control-room route." }));

  const sweep = setInterval(() => { try { sessions.get("__sweep__"); } catch (e) { dbg(e); } }, 10 * 60 * 1000);
  if (sweep && typeof sweep.unref === "function") sweep.unref();

  return { router, config: cfg, sessions, throttle, audit: auditLog };
}

module.exports = {
  create,
  hashPassword,
  verifyPassword,
  safeEqual,
  readConfig,
  createSessions,
  createThrottle,
  readCookie,
  cookieHeader,
  sameOrigin,
  COOKIE,
  SESSION_TTL,
  IDLE_TTL,
  MAX_FAILS,
  FAIL_WINDOW
};
