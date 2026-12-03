/* ============================================================
   AURA security + privacy surface.

   headers   — one middleware, every response: no MIME sniffing, no referrer leak,
               no third-party camera/mic/geolocation, HSTS on https, and `no-store`
               on every path that can carry personal data.
   privacy   — /v1/privacy reports what the SERVER holds for the signed-in account
               (sizes and counts, never content) and /v1/privacy/purge deletes all
               of it. Both are scoped to the verified uid; nothing here accepts a
               uid from the request body.
   ============================================================ */
const express = require("express");

/* paths whose answers are personal: never let a cache or a proxy keep them */
const PRIVATE = /^\/(api\/|v1\/(userdata|privacy|integrations|admin))/i;

function headers(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  /* the app itself needs camera, mic and screen capture; nothing else may ask */
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  if (req.secure || proto === "https") res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  if (PRIVATE.test(String(req.path || ""))) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
  }
  next();
}

function createPrivacy(opts) {
  const o = opts || {};
  const verify = typeof o.verify === "function" ? o.verify : async () => null;
  const inspect = typeof o.inspect === "function" ? o.inspect : async () => ({});
  const purge = typeof o.purge === "function" ? o.purge : async () => ({});

  const router = express.Router();

  router.get("/v1/privacy", async (req, res) => {
    let u = null;
    try { u = await verify(req); } catch (e) { u = null; }
    if (!u) return res.status(401).json({ error: "Sign in to see what the server holds." });
    res.setHeader("Cache-Control", "no-store");
    try {
      const report = await inspect(u);
      res.json(Object.assign({
        ok: true,
        account: { uid: String(u.uid || ""), email: u.email || "", name: u.name || "" },
        leaves: {
          questions: "Your question text goes to this backend and then to the model provider that answers it.",
          screen: "A co-pilot frame is sent only while you are sharing, and is not stored on the server.",
          files: "A document you attach is chunked and stored under your own account id until you delete it."
        },
        retention: {
          cloud: "Until you press delete — no automatic expiry.",
          local: "Chats, notes and settings stay in this browser until you clear them."
        }
      }, report || {}));
    } catch (e) {
      res.status(500).json({ error: "Could not read the privacy report." });
    }
  });

  router.post("/v1/privacy/purge", async (req, res) => {
    let u = null;
    try { u = await verify(req); } catch (e) { u = null; }
    if (!u) return res.status(401).json({ error: "Sign in first." });
    /* a destructive call needs a typed confirmation, not just a click */
    if (String((req.body || {}).confirm || "") !== "DELETE") {
      return res.status(400).json({ error: "Send { confirm: \"DELETE\" } to wipe server data." });
    }
    try {
      const out = await purge(u);
      res.json({ ok: true, deleted: out || {} });
    } catch (e) {
      res.status(500).json({ error: "Delete failed — nothing was removed silently." });
    }
  });

  return router;
}

module.exports = { headers, createPrivacy, PRIVATE };
