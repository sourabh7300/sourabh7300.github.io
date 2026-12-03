/* Security + privacy checks: headers on every answer, no caching of personal paths,
   and a purge that only ever touches the VERIFIED account.
   Run: node security.test.js */
"use strict";

const http = require("http");
const express = require("express");
const S = require("./security");

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? "  → " + extra : "")); }
};

function listen(app) {
  return new Promise((res) => {
    const srv = http.createServer(app).listen(0, "127.0.0.1", () => res({ srv, port: srv.address().port }));
  });
}
function request(port, method, p, body, headers) {
  return new Promise((res, rej) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({ host: "127.0.0.1", port, path: p, method,
      headers: Object.assign({ "Content-Type": "application/json" }, data ? { "Content-Length": Buffer.byteLength(data) } : {}, headers || {}) },
      (r) => {
        let out = "";
        r.on("data", (c) => { out += c; });
        r.on("end", () => { let json = null; try { json = JSON.parse(out); } catch (e) {} res({ status: r.statusCode, json, text: out, headers: r.headers }); });
      });
    req.on("error", rej);
    if (data) req.write(data);
    req.end();
  });
}

(async () => {
  console.log("security: headers on every answer");
  const stub = express();
  stub.use(S.headers);
  stub.get("/v1/chat/completions", (req, res) => res.json({ ok: true }));
  stub.get("/v1/userdata", (req, res) => res.json({ ok: true }));
  stub.get("/api/integrations", (req, res) => res.json({ ok: true }));
  const s = await listen(stub);

  const chat = await request(s.port, "GET", "/v1/chat/completions");
  ok("nosniff is set", chat.headers["x-content-type-options"] === "nosniff");
  ok("referrer is not leaked", chat.headers["referrer-policy"] === "strict-origin-when-cross-origin");
  ok("camera/mic are limited to this origin", /camera=\(self\)/.test(chat.headers["permissions-policy"] || "") &&
    /microphone=\(self\)/.test(chat.headers["permissions-policy"] || ""));
  ok("no HSTS on plain http", !chat.headers["strict-transport-security"]);
  const httpsReq = await request(s.port, "GET", "/v1/chat/completions", null, { "x-forwarded-proto": "https" });
  ok("HSTS appears behind https", /max-age=/.test(httpsReq.headers["strict-transport-security"] || ""));

  const ud = await request(s.port, "GET", "/v1/userdata");
  ok("personal data is never cached", /no-store/.test(ud.headers["cache-control"] || ""));
  const ints = await request(s.port, "GET", "/api/integrations");
  ok("integration answers are never cached", /no-store/.test(ints.headers["cache-control"] || ""));
  ok("an ordinary answer is still cacheable", !/no-store/.test(chat.headers["cache-control"] || ""));

  console.log("\nsecurity: privacy is scoped to the verified account");
  let seen = [];
  const app = express();
  app.use(express.json());
  app.use(S.createPrivacy({
    verify: async (req) => {
      const h = String(req.headers.authorization || "");
      if (h === "Bearer alice") return { uid: "alice", email: "alice@example.com" };
      if (h === "Bearer bob") return { uid: "bob", email: "" };
      return null;
    },
    inspect: async (u) => ({ holds: { userBlobBytes: u.uid === "alice" ? 120 : 0, ragFiles: 2, integrations: 1 } }),
    purge: async (u) => { seen.push(u.uid); return { account: true, documents: 2, integrations: 1 }; }
  }));
  const c = await listen(app);

  const anon = await request(c.port, "GET", "/v1/privacy");
  ok("the report needs a session", anon.status === 401);

  const mine = await request(c.port, "GET", "/v1/privacy", null, { Authorization: "Bearer alice" });
  ok("the report names the verified account", mine.status === 200 && mine.json.account.uid === "alice");
  ok("the report carries counts, not content", mine.json.holds.userBlobBytes === 120 && mine.json.holds.ragFiles === 2);
  ok("the report explains what leaves the device", !!(mine.json.leaves && mine.json.leaves.questions));
  ok("the report states retention", !!(mine.json.retention && mine.json.retention.cloud));
  ok("the report is not cacheable", /no-store/.test(mine.headers["cache-control"] || ""));

  const noConfirm = await request(c.port, "POST", "/v1/privacy/purge", {}, { Authorization: "Bearer alice" });
  ok("a purge without the typed confirmation is refused", noConfirm.status === 400 && seen.length === 0);

  const forged = await request(c.port, "POST", "/v1/privacy/purge", { confirm: "DELETE", uid: "bob" }, { Authorization: "Bearer alice" });
  ok("a forged uid in the body is ignored", forged.status === 200 && seen.length === 1 && seen[0] === "alice");

  const third = await request(c.port, "POST", "/v1/privacy/purge", { confirm: "DELETE" });
  ok("a purge without a session is refused", third.status === 401 && seen.length === 1);

  const bobs = await request(c.port, "POST", "/v1/privacy/purge", { confirm: "DELETE" }, { Authorization: "Bearer bob" });
  ok("another account purges only itself", bobs.status === 200 && seen.length === 2 && seen[1] === "bob");

  s.srv.close(); c.srv.close();
  console.log("");
  if (fail) { console.log(fail + " check(s) failed, " + pass + " passed"); process.exit(1); }
  console.log("all " + pass + " security checks passed");
})();
