/* Integrations tests: a connection exists only after a real verification, a key is
   never echoed back, and an OAuth-only app is honestly refused.
   Run: node integrations.test.js */
"use strict";

const os = require("os");
const path = require("path");
const fs = require("fs");
const http = require("http");
const express = require("express");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "aura-integ-"));
process.env.INTEGRATIONS_DIR = TMP;
process.env.INTEGRATIONS_FILE = path.join(TMP, "integrations.json");
delete process.env.INTEGRATIONS_KEY;

const I = require("./integrations");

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
  console.log("integrations: the catalog");
  const cat = I.CATALOG;
  ok("catalog is not empty", cat.length >= 12, cat.length);
  ok("every id is unique", new Set(cat.map((e) => e.id)).size === cat.length);
  const wanted = ["gmail", "gdrive", "gcal", "github", "slack", "notion", "linear", "sentry", "supabase", "vercel", "posthog", "outlook", "discord", "teams"];
  const missing = wanted.filter((id) => !cat.some((e) => e.id === id));
  ok("the apps the owner listed are all present", missing.length === 0, missing.join(","));
  const tokenOnes = cat.filter((e) => e.auth === "token");
  ok("every token app has at least one field", tokenOnes.every((e) => (e.fields || []).length > 0));
  ok("every token app has a verifier", tokenOnes.every((e) => typeof I.VERIFY[e.id] === "function"),
    tokenOnes.filter((e) => typeof I.VERIFY[e.id] !== "function").map((e) => e.id).join(","));
  const oauthOnes = cat.filter((e) => e.auth === "oauth");
  ok("OAuth-only apps have no fake verifier", oauthOnes.every((e) => typeof I.VERIFY[e.id] !== "function"));
  ok("OAuth-only apps name the scopes they need", oauthOnes.every((e) => String(e.scopes || "").trim().length > 0));
  ok("every app names a group the page renders", cat.every((e) => ["popular", "dev", "comms"].includes(e.group)));

  console.log("\nintegrations: a key at rest");
  const box = I.seal({ token: "ghp_supersecretvalue" });
  ok("sealed box is not the plaintext", JSON.stringify(box).indexOf("supersecret") === -1);
  ok("sealed box opens back", (I.open(box) || {}).token === "ghp_supersecretvalue");
  const tampered = Object.assign({}, box, { tag: "0".repeat(32) });
  ok("a tampered box does not open", I.open(tampered) === null);

  console.log("\nintegrations: the API surface");
  const app = express();
  app.use(express.json());
  app.use(I.create({}));
  const c = await listen(app);

  const device = { "X-Aura-Owner": "device_test_123456" };
  const anon = await request(c.port, "GET", "/api/integrations");
  ok("a visitor without a device key is not signed in", anon.status === 200 && anon.json.signedIn === false);
  ok("the anonymous list still shows the catalog", (anon.json.providers || []).length === cat.length);
  ok("the list never carries a stored secret", anon.json.providers.every((p) => !("secret" in p) && !("token" in p)));

  const list = await request(c.port, "GET", "/api/integrations", null, device);
  ok("nothing is connected on a fresh device", list.json.providers.every((p) => p.state !== "connected"));
  ok("OAuth apps report their honest state", list.json.providers.filter((p) => p.auth === "oauth").every((p) => p.state === "oauth"));

  const noKey = await request(c.port, "POST", "/api/integrations/connect", { id: "github", fields: {} });
  ok("connect without a device key is refused", noKey.status === 401);

  const bad = await request(c.port, "POST", "/api/integrations/connect", { id: "github", fields: { token: "ghp_wrong" } }, device);
  ok("a token the service rejects is not stored", bad.status === 400 && bad.json.error === "not-verified");

  const afterBad = await request(c.port, "GET", "/api/integrations", null, device);
  ok("a failed connect leaves the app unconnected", afterBad.json.providers.find((p) => p.id === "github").state === "available");

  const oauthTry = await request(c.port, "POST", "/api/integrations/connect", { id: "gmail", fields: { token: "x" } }, device);
  ok("an OAuth-only app is refused, not faked", oauthTry.status === 409 && oauthTry.json.error === "oauth");

  const unknown = await request(c.port, "POST", "/api/integrations/connect", { id: "nope", fields: {} }, device);
  ok("an unknown app id is a 404", unknown.status === 404);

  /* the network call is stubbed here; the real verifier is what the live service runs */
  I.VERIFY.github = async () => "@tester";
  const good = await request(c.port, "POST", "/api/integrations/connect", { id: "github", fields: { token: "ghp_supersecretvalue" } }, device);
  ok("a verified token connects the app", good.status === 200 && good.json.provider.state === "connected");
  ok("the verified account is shown", good.json.provider.account === "@tester");
  ok("the response never echoes the token", JSON.stringify(good.json).indexOf("supersecret") === -1);

  const stored = fs.readFileSync(process.env.INTEGRATIONS_FILE, "utf8");
  ok("the token is not on disk in plain text", stored.indexOf("supersecret") === -1);

  const other = await request(c.port, "GET", "/api/integrations", null, { "X-Aura-Owner": "device_other_987654" });
  ok("another device does not see this connection", other.json.providers.every((p) => p.state !== "connected"));

  const check = await request(c.port, "POST", "/api/integrations/check", { id: "github" }, device);
  ok("check re-verifies the stored key", check.status === 200 && check.json.provider.state === "connected");

  const off = await request(c.port, "POST", "/api/integrations/disconnect", { id: "github" }, device);
  ok("disconnect returns the app to available", off.json.provider.state === "available");

  const after = await request(c.port, "GET", "/api/integrations", null, device);
  ok("a disconnected app is gone from the stored list", after.json.providers.find((p) => p.id === "github").state === "available");

  console.log("\nintegrations: connections follow the account");
  const app2 = express();
  app2.use(express.json());
  app2.use(I.create({ verifyToken: async (t) => (t === "alice-token" ? { uid: "alice" } : null) }));
  const c2 = await listen(app2);
  const aliceAuth = { Authorization: "Bearer alice-token", "X-Aura-Owner": "device_test_123456" };
  const bobAuth = { Authorization: "Bearer bob-token", "X-Aura-Owner": "device_bob_123456" };
  const aliceConnect = await request(c2.port, "POST", "/api/integrations/connect", { id: "github", fields: { token: "ghp_alice" } }, aliceAuth);
  ok("a signed-in owner connects on the account", aliceConnect.status === 200 && aliceConnect.json.provider.state === "connected");
  const aliceList = await request(c2.port, "GET", "/api/integrations", null, aliceAuth);
  ok("the list reports the account scope", aliceList.json.scope === "account");
  const bobList = await request(c2.port, "GET", "/api/integrations", null, bobAuth);
  ok("another account on another device sees no connection", bobList.json.providers.every((p) => p.state !== "connected"));
  const deviceOnly = await request(c2.port, "GET", "/api/integrations", null, { "X-Aura-Owner": "device_test_123456" });
  ok("the same browser without a session falls back to its device key", deviceOnly.json.scope === "device" && deviceOnly.json.providers.every((p) => p.state !== "connected"));
  const forged = await request(c2.port, "GET", "/api/integrations", null, { Authorization: "Bearer made-up", "X-Aura-Owner": "device_test_123456" });
  ok("an unverifiable token is not trusted as an account", forged.json.scope === "device");

  console.log("\nintegrations: a device connection can move into the account");
  /* the browser connected Linear before signing in; only the person can move it */
  I.VERIFY.linear = async () => "before@signin";
  const devKey = "device_pre_signin_9a8b7c";
  const pre = await request(c2.port, "POST", "/api/integrations/connect", { id: "linear", fields: { token: "lin_pre" } }, { "X-Aura-Owner": devKey });
  ok("the connection exists before signing in", pre.status === 200 && pre.json.provider.state === "connected");

  const aliceOnPre = { Authorization: "Bearer alice-token", "X-Aura-Owner": devKey };
  const signed = await request(c2.port, "GET", "/api/integrations", null, aliceOnPre);
  const prow = signed.json.providers.find((p) => p.id === "linear");
  ok("signing in still shows it, marked as this device", prow.state === "connected" && prow.pendingMove === true);
  ok("the list counts what is waiting to move", signed.json.pendingMove === 1);

  const elsewhere = await request(c2.port, "GET", "/api/integrations", null, { Authorization: "Bearer alice-token", "X-Aura-Owner": "device_elsewhere_111" });
  ok("another browser of the same account does not inherit it silently", elsewhere.json.providers.find((p) => p.id === "linear").state !== "connected");

  const anonClaim = await request(c2.port, "POST", "/api/integrations/claim", {}, { "X-Aura-Owner": devKey });
  ok("moving needs a verified account", anonClaim.status === 401 && anonClaim.json.error === "needs-account");
  const stillDevice = await request(c2.port, "GET", "/api/integrations", null, { "X-Aura-Owner": devKey });
  ok("a refused move changes nothing", stillDevice.json.providers.find((p) => p.id === "linear").state === "connected");

  const claim = await request(c2.port, "POST", "/api/integrations/claim", {}, aliceOnPre);
  ok("a signed-in move takes the connection", claim.status === 200 && claim.json.moved.indexOf("linear") >= 0);
  const nowAccount = await request(c2.port, "GET", "/api/integrations", null, { Authorization: "Bearer alice-token", "X-Aura-Owner": "device_elsewhere_111" });
  ok("it now follows the account on any browser", nowAccount.json.providers.find((p) => p.id === "linear").state === "connected");
  const devGone = await request(c2.port, "GET", "/api/integrations", null, { "X-Aura-Owner": devKey });
  ok("the device copy is deleted, so no other account can pick it up", devGone.json.providers.find((p) => p.id === "linear").state !== "connected");

  await request(c2.port, "POST", "/api/integrations/connect", { id: "linear", fields: { token: "lin_second" } }, { "X-Aura-Owner": devKey });
  const claim2 = await request(c2.port, "POST", "/api/integrations/claim", {}, aliceOnPre);
  ok("an app the account already has is kept, not overwritten", claim2.json.kept.indexOf("linear") >= 0 && claim2.json.moved.length === 0);
  const devAfterKept = await request(c2.port, "GET", "/api/integrations", null, { "X-Aura-Owner": devKey });
  ok("the dropped device copy still leaves the browser", devAfterKept.json.providers.find((p) => p.id === "linear").state !== "connected");

  c2.srv.close();

  console.log("\nintegrations: the connect route is rate limited");
  /* the route spends an outbound call per attempt, so it must not be free to hammer */
  const app3 = express();
  app3.use(express.json());
  app3.use(I.create({ verifyToken: async () => null }));
  const c3 = await listen(app3);
  const flood = { "X-Aura-Owner": "device_flood_123456", "X-Forwarded-For": "203.0.113.9" };
  let last = 0;
  for (let i = 0; i < 31; i++) {
    const r = await request(c3.port, "POST", "/api/integrations/connect", { id: "github", fields: { token: "ghp_x" } }, flood);
    last = r.status;
  }
  ok("the 31st attempt in a minute is refused", last === 429, last);
  const otherAddr = { "X-Aura-Owner": "device_flood_123456", "X-Forwarded-For": "198.51.100.7" };
  const fresh = await request(c3.port, "POST", "/api/integrations/connect", { id: "github", fields: { token: "ghp_x" } }, otherAddr);
  ok("another address is not blocked by it", fresh.status !== 429, fresh.status);
  const stillReads = await request(c3.port, "GET", "/api/integrations", null, flood);
  ok("reading the catalog still works while attempts are limited", stillReads.status === 200);
  c3.srv.close();

  c.srv.close();
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}

  console.log("");
  if (fail) { console.log(fail + " check(s) failed, " + pass + " passed"); process.exit(1); }
  console.log("all " + pass + " integration checks passed");
})();
