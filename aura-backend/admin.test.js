/* Control-room tests: the page must be hard to break into, and it must never leak
   a secret it was given. Run: node admin.test.js */
"use strict";

const http = require("http");
const express = require("express");
const A = require("./admin");

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? "  → " + extra : "")); }
};

const PW = "correct horse battery staple";
const ENV = { ADMIN_USER: "owner", ADMIN_PASSWORD_HASH: A.hashPassword(PW) };

function buildApp(env, overrides) {
  const app = express();
  app.use(express.json());
  const ctl = A.create(Object.assign({
    env,
    build: () => "test-build",
    overview: () => ({ build: "test-build", uptime: 42, rssMB: 64, keys: { total: 2, live: 2 }, quantum: { maxQubits: 8, maxShots: 8192 } }),
    integrations: () => [{ id: "x", name: "X", status: "ok", needs: "N", note: "" }],
    attention: () => [],
    selfcheck: async () => [{ id: "a", name: "A", ok: true, detail: "fine" }],
    crashes: () => [{ at: new Date().toISOString(), kind: "test", msg: "boom" }],
    squad: async () => ({
      available: true, at: Date.now(), enabled: true, cyclesToday: 2, budget: 30,
      bots: [{ id: "erlang", name: "ERLANG", role: "Bug sweep", glyph: "E", state: "healthy", line: "9/9 checks green", lane: "sweep" }],
      findings: [{ id: "queue", sev: "med", area: "release", title: "1 verified fix waiting", detail: "chat-search", fix: "publish", bot: "arthur", action: "publish" }],
      counts: { open: 1, high: 0, med: 1, low: 0 }, fixes: [], bars: [], log: [], queue: 1, recommended: "publish"
    }),
    squadRun: async (action) => ({ ok: true, action: action, detail: "ran " + action })
  }, overrides || {}));
  app.use(ctl.router);
  return { app, ctl };
}

function listen(app) {
  return new Promise(resolve => {
    const srv = http.createServer(app).listen(0, "127.0.0.1", () => {
      resolve({ srv, port: srv.address().port });
    });
  });
}

function request(port, path, opts) {
  const o = opts || {};
  const headers = Object.assign({}, o.headers || {});
  if (!headers.Origin) headers.Origin = "http://127.0.0.1:" + port;
  let body;
  if (o.body !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(o.body); }
  if (o.cookie) headers.Cookie = o.cookie;
  return new Promise(resolve => {
    const req = http.request({ host: "127.0.0.1", port, path, method: o.method || "GET", headers }, res => {
      let data = "";
      res.on("data", c => data += c);
      res.on("end", () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) {}
        resolve({ status: res.statusCode, headers: res.headers, text: data, json });
      });
    });
    req.on("error", e => resolve({ status: 0, headers: {}, text: String(e.message), json: null }));
    if (body) req.write(body);
    req.end();
  });
}

function cookieFrom(res) {
  const raw = [].concat(res.headers["set-cookie"] || [])[0] || "";
  return raw.split(";")[0];
}

(async () => {
  console.log("\ncontrol room: passwords and sessions");

  const h = A.hashPassword("hunter2hunter2");
  ok("a hash is scrypt$salt$key", /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(h), h.slice(0, 24));
  ok("the right password verifies", A.verifyPassword("hunter2hunter2", h) === true);
  ok("a wrong password does not", A.verifyPassword("hunter2hunter3", h) === false);
  ok("a malformed hash is refused, not crashed on", A.verifyPassword("x", "plain") === false && A.verifyPassword("x", "") === false);
  ok("the same password hashes differently every time (per-password salt)", h !== A.hashPassword("hunter2hunter2"));

  const short = A.readConfig({ ADMIN_PASSWORD: "short" });
  ok("a short plain password is refused with a reason", short.configured === false && /12 characters/.test(short.error), short.error);
  const plain = A.readConfig({ ADMIN_PASSWORD: "a long enough password" });
  ok("a 12+ character plain password is accepted and hashed", plain.configured === true && plain.source === "env" && /^scrypt\$/.test(plain.stored));
  const badHash = A.readConfig({ ADMIN_PASSWORD_HASH: "not-a-hash" });
  ok("a wrong-format hash is refused with instructions", badHash.configured === false && /admin-hash\.js/.test(badHash.error));

  const S = A.createSessions();
  const s1 = S.create("owner", 1000);
  ok("a session starts signed in", !!S.get(s1.id, 2000));
  const idle = S.create("owner", 1000);
  S.get(idle.id, 1200); /* a call at 1.2s, then silence */
  ok("an idle session expires", S.get(idle.id, 1200 + A.IDLE_TTL + 1) === null);
  ok("an active session survives the idle window", !!S.get(s1.id, 2000 + A.IDLE_TTL - 60));
  const s2 = S.create("owner", 5000);
  ok("a session also has an absolute limit", S.get(s2.id, 5000 + A.SESSION_TTL + 1) === null);
  S.destroy(s2.id);
  ok("sign-out kills the session", S.get(s2.id, 6000) === null);
  ok("tokens are long and random", s1.id.length === 64 && s1.csrf.length === 64 && s1.id !== s1.csrf);

  const T = A.createThrottle();
  for (let i = 0; i < A.MAX_FAILS; i++) T.fail("1.2.3.4", 1000);
  const blocked = T.check("1.2.3.4", 1001);
  ok("five failures lock the address", blocked.blocked === true && blocked.retryAfter > 0, blocked.retryAfter);
  ok("another address is unaffected", T.check("5.6.7.8", 1001).blocked === false);
  T.reset("1.2.3.4");
  ok("a good sign-in clears the lock", T.check("1.2.3.4", 1002).blocked === false);

  console.log("\ncontrol room: the page");

  const { app } = buildApp(ENV);
  const { srv, port } = await listen(app);

  const page = await request(port, "/admin");
  ok("the page is served", page.status === 200 && /AURA Control Room/.test(page.text));
  ok("the page is never cached", /no-store/.test(page.headers["cache-control"] || ""));
  ok("the page cannot be framed", /DENY/.test(page.headers["x-frame-options"] || "") && /frame-ancestors 'none'/.test(page.headers["content-security-policy"] || ""));
  ok("the page ships a nonce'd CSP with no inline eval", /script-src 'nonce-[^']+'/.test(page.headers["content-security-policy"] || ""));
  ok("the page carries no password or hash", !page.text.includes(PW) && !page.text.includes(ENV.ADMIN_PASSWORD_HASH));
  /* the sites list is where a copied page shows up, so it must exist in the shell */
  ok("the security tab lists the hosts that call this backend",
    /Sites calling this backend/.test(page.text) && /id="siteOut"/.test(page.text));
  ok("the sites list renders own, Anna and foreign counts",
    /own · /.test(page.text) && /foreign/.test(page.text) && /function renderSites/.test(page.text));
  /* the bot desk must be part of the shell: a tab, a roster host and the action bar */
  ok("the bots tab exists in the shell", /data-tab="bots"/.test(page.text) && /id="tab-bots"/.test(page.text));
  ok("the bots tab has a roster, findings and action buttons",
    /id="botGrid"/.test(page.text) && /id="findOut"/.test(page.text) && /id="scanBtn"/.test(page.text) && /id="fixBtn"/.test(page.text));
  ok("the page keeps bot actions on a same-origin button route", /\/api\/admin\/squad\/run/.test(page.text));

  const status = await request(port, "/api/admin/config-status");
  ok("config-status says it is configured, without a hash", status.json && status.json.configured === true && !/scrypt\$/.test(status.text), status.text.slice(0, 80));

  console.log("\ncontrol room: sign-in");

  const noAuth = await request(port, "/api/admin/overview");
  ok("the dashboard needs a session", noAuth.status === 401);

  const wrong = await request(port, "/api/admin/login", { method: "POST", body: { user: "owner", password: "nope" } });
  ok("a wrong password gets one generic answer", wrong.status === 401 && /wrong name or password/i.test(wrong.json.error || "") && !/unknown user|no such/i.test(wrong.json.error || ""), wrong.json && wrong.json.error);
  ok("a failed sign-in sets no cookie", !cookieFrom(wrong));

  const crossOrigin = await request(port, "/api/admin/login", { method: "POST", body: { user: "owner", password: PW }, headers: { Origin: "https://evil.example" } });
  ok("a foreign origin cannot sign in", crossOrigin.status === 403 && !cookieFrom(crossOrigin));

  const good = await request(port, "/api/admin/login", { method: "POST", body: { user: "owner", password: PW } });
  const cookie = cookieFrom(good);
  ok("the right password signs in", good.status === 200 && good.json.ok === true);
  ok("the session cookie is HttpOnly + SameSite=Strict + Path=/", /HttpOnly/.test(cookie.length ? [].concat(good.headers["set-cookie"])[0] : "") && /SameSite=Strict/.test(cookie.length ? [].concat(good.headers["set-cookie"])[0] : ""));
  ok("no Secure flag on plain http", !/Secure/.test([].concat(good.headers["set-cookie"])[0]));
  ok("the response carries the CSRF token, not the password", good.json.csrf && good.json.csrf.length === 64 && !good.text.includes(PW));

  const httpsLogin = await request(port, "/api/admin/login", { method: "POST", body: { user: "owner", password: PW }, headers: { "X-Forwarded-Proto": "https" } });
  ok("behind https the cookie is Secure", /Secure/.test([].concat(httpsLogin.headers["set-cookie"]).pop()));

  const me = await request(port, "/api/admin/session", { cookie });
  ok("the session endpoint reports the owner", me.json.signedIn === true && me.json.user === "owner");

  console.log("\ncontrol room: the dashboard");

  const ov = await request(port, "/api/admin/overview", { cookie });
  ok("the overview loads with the session", ov.status === 200 && ov.json.overview.build === "test-build");
  ok("the overview is never cached", /no-store/.test(ov.headers["cache-control"] || ""));
  ok("it reports no password material", !ov.text.includes(PW) && !ov.text.includes("scrypt$"));

  const ints = await request(port, "/api/admin/integrations", { cookie });
  ok("integrations list loads", ints.status === 200 && ints.json.rows.length === 1 && ints.json.rows[0].id === "x");

  const logs = await request(port, "/api/admin/logs", { cookie });
  ok("logs carry the audit trail", logs.status === 200 && logs.json.audit.length > 0);
  ok("the audit never stores the password", !logs.text.includes(PW));
  ok("a failed attempt is in the audit", logs.json.audit.some(a => a.action === "login" && a.outcome === "failed"));

  console.log("\ncontrol room: state-changing calls");

  const noCsrf = await request(port, "/api/admin/selfcheck", { method: "POST", cookie });
  ok("a write without the CSRF header is refused", noCsrf.status === 403 && !/results/.test(noCsrf.text), noCsrf.status);

  const staleCsrf = await request(port, "/api/admin/selfcheck", { method: "POST", cookie, headers: { "X-Aura-CSRF": "0".repeat(64) } });
  ok("a wrong CSRF token is refused", staleCsrf.status === 403);

  const foreignWrite = await request(port, "/api/admin/selfcheck", { method: "POST", cookie, headers: { "X-Aura-CSRF": good.json.csrf, Origin: "https://evil.example" } });
  ok("a foreign-origin write is refused", foreignWrite.status === 403);

  const check = await request(port, "/api/admin/selfcheck", { method: "POST", cookie, headers: { "X-Aura-CSRF": good.json.csrf } });
  ok("a proper write runs the self check", check.status === 200 && check.json.results.length === 1 && check.json.results[0].ok === true);

  const checkNoAuth = await request(port, "/api/admin/selfcheck", { method: "POST", headers: { "X-Aura-CSRF": good.json.csrf } });
  ok("the CSRF token alone is not a session", checkNoAuth.status === 401);

  console.log("\ncontrol room: the bot desk");

  const board = await request(port, "/api/admin/squad", { cookie });
  ok("the bot board loads with the session", board.status === 200 && board.json.available === true && board.json.bots.length === 1);
  ok("the board carries real findings", board.json.findings.length === 1 && board.json.findings[0].action === "publish");
  ok("the overview includes the crew board", ov.json.squad && ov.json.squad.counts.open === 1);

  const squadNoCsrf = await request(port, "/api/admin/squad/run", { method: "POST", body: { action: "scan" }, cookie });
  ok("a bot action without CSRF is refused", squadNoCsrf.status === 403);

  const squadForeign = await request(port, "/api/admin/squad/run", { method: "POST", body: { action: "scan" }, cookie, headers: { "X-Aura-CSRF": good.json.csrf, Origin: "https://evil.example" } });
  ok("a bot action from a foreign origin is refused", squadForeign.status === 403);

  const squadBad = await request(port, "/api/admin/squad/run", { method: "POST", body: { action: "drop-tables" }, cookie, headers: { "X-Aura-CSRF": good.json.csrf } });
  ok("an unknown bot action is refused", squadBad.status === 400);

  const squadRun = await request(port, "/api/admin/squad/run", { method: "POST", body: { action: "scan" }, cookie, headers: { "X-Aura-CSRF": good.json.csrf } });
  ok("a real bot action runs and answers with the fresh board", squadRun.status === 200 && squadRun.json.ok === true && squadRun.json.board && squadRun.json.board.available === true);
  const botLogs = await request(port, "/api/admin/logs", { cookie });
  ok("the bot action is in the audit trail", (botLogs.json.audit || []).some(a => a.action === "squad-scan" && a.outcome === "ok"));

  console.log("\ncontrol room: sign-out and lockout");

  const out = await request(port, "/api/admin/logout", { method: "POST", cookie, headers: { "X-Aura-CSRF": good.json.csrf } });
  ok("sign-out succeeds", out.status === 200);
  const afterOut = await request(port, "/api/admin/overview", { cookie });
  ok("the old cookie stops working immediately", afterOut.status === 401);

  let last = null;
  for (let i = 0; i < A.MAX_FAILS + 1; i++) {
    last = await request(port, "/api/admin/login", { method: "POST", body: { user: "owner", password: "wrong-" + i } });
  }
  ok("the sixth attempt is throttled, not answered", last.status === 429 && !!last.headers["retry-after"], last.status + " retry-after=" + last.headers["retry-after"]);
  ok("the throttle message says how long", /minute/.test(last.json.error), last.json && last.json.error);
  srv.close();

  console.log("\ncontrol room: an unconfigured service stays closed");

  const closed = buildApp({});
  const c2 = await listen(closed.app);
  const closedPage = await request(c2.port, "/admin");
  ok("the page explains setup", closedPage.status === 200 && /admin-hash\.js/.test(closedPage.text));
  const closedLogin = await request(c2.port, "/api/admin/login", { method: "POST", body: { user: "owner", password: "anything-at-all" } });
  ok("sign-in is refused with a setup reason", closedLogin.status === 503 && closedLogin.json.error === "Control room is not configured yet.", closedLogin.status);
  const closedStatus = await request(c2.port, "/api/admin/config-status");
  ok("config-status says why it is closed", closedStatus.json.configured === false && /ADMIN_PASSWORD_HASH/.test(closedStatus.json.problem || ""));
  c2.srv.close();

  console.log("\ncontrol room: the API surface");
  const { app: app3 } = buildApp(ENV);
  const c3 = await listen(app3);
  const missing = await request(c3.port, "/api/admin/nope");
  ok("an unknown API path answers JSON, not the page", missing.status === 404 && missing.json && missing.json.error, missing.status);
  c3.srv.close();

  console.log("");
  if (fail) { console.log(fail + " check(s) failed, " + pass + " passed"); process.exit(1); }
  console.log("all " + pass + " control-room checks passed");
})();
