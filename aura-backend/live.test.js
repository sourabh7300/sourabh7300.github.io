/* AURA Live tests: the public showpiece must load with safe headers, read its
   public feed, and never leak secret material. Offline only.
   Run: node live.test.js */
"use strict";

const http = require("http");
const express = require("express");
const L = require("./live-ui");

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? "  → " + extra : "")); }
};

function listen(app) {
  return new Promise(resolve => {
    const srv = http.createServer(app).listen(0, "127.0.0.1", () => resolve({ srv, port: srv.address().port }));
  });
}
function request(port, path) {
  return new Promise(resolve => {
    http.get({ host: "127.0.0.1", port, path }, res => {
      let data = "";
      res.on("data", c => data += c);
      res.on("end", () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) {}
        resolve({ status: res.statusCode, headers: res.headers, text: data, json });
      });
    }).on("error", e => resolve({ status: 0, headers: {}, text: String(e.message), json: null }));
  });
}

const sample = {
  build: "abc1234",
  uptime: 9384,
  crashes: 0,
  started: new Date().toISOString(),
  lanes: [{ id: "boot", name: "Boot completed", ok: true, detail: "ready" }],
  lanesGreen: 1,
  lanesTotal: 1,
  bots: [{ id: "erlang", name: "ERLANG", role: "Bug sweep", glyph: "E", state: "healthy", line: "9/9 checks green", lane: "sweeps the real system" }],
  counts: { open: 0, high: 0, med: 0, low: 0 },
  fixes: [{ at: Date.now(), bot: "arthur", what: "chat-search", result: "published abc1234", source: "publish" }],
  bars: [{ day: "2026-12-28", label: "Mon", count: 1 }],
  progress: { done: 4, total: 10 },
  cyclesToday: 2,
  budget: 30,
  autopilot: { loaded: true, enabled: true, paused: "" }
};

(async () => {
  console.log("live: the page");
  const app = express();
  const room = L.create({ build: () => "abc1234", data: async () => sample });
  app.use(room.router);
  const { srv, port } = await listen(app);

  const page = await request(port, "/live");
  ok("the page is served", page.status === 200 && /AURA Live/.test(page.text));
  ok("the page is never cached", /no-store/.test(page.headers["cache-control"] || ""));
  ok("the page cannot be framed", /DENY/.test(page.headers["x-frame-options"] || "") && /frame-ancestors 'none'/.test(page.headers["content-security-policy"] || ""));
  ok("the page ships a nonce'd CSP with no inline eval", /script-src 'nonce-[^']+'/.test(page.headers["content-security-policy"] || "") && /style-src 'nonce-[^']+'/.test(page.headers["content-security-policy"] || ""));
  ok("the nonce is unique per request", (await request(port, "/live")).headers["content-security-policy"] !== page.headers["content-security-policy"]);
  ok("the page has no inline style attribute", !/\sstyle="/.test(page.text.replace(/<style[\s\S]*?<\/style>/g, "")));
  ok("the page has real hero and call to action copy", /The AI workspace that/.test(page.text) && /Open AURA now/.test(page.text) && /Share this page/.test(page.text));
  ok("the page links the app, proof and repo", /sourabh7300\.github\.io\/aura\/aura\.html/.test(page.text) && /proof\.html/.test(page.text) && /github\.com\/sourabh7300\/aura/.test(page.text));
  ok("the page reads only the public live feed", /fetch\("\/api\/live"/.test(page.text) && !/\/api\/admin/.test(page.text));

  console.log("\nlive: the public feed");
  const feed = await request(port, "/api/live");
  ok("the feed answers JSON", feed.status === 200 && feed.json && feed.json.ok === true);
  ok("the feed is never cached", /no-store/.test(feed.headers["cache-control"] || ""));
  ok("the feed carries the board summary", feed.json && feed.json.build === "abc1234" && feed.json.bots.length === 1 && feed.json.fixes.length === 1 && feed.json.lanesGreen === 1);
  ok("the feed stamps its read time", typeof feed.json.at === "number" && feed.json.at > 0);
  ok("the page itself embeds no live data or secret", !page.text.includes("published abc1234") && !/scrypt\$|AI_KEY_|ANTHROPIC_API_KEY/.test(page.text));

  console.log("\nlive: failure and scope");
  const brokenApp = express();
  brokenApp.use(L.create({ build: () => "x", data: async () => { throw new Error("boom"); } }).router);
  const b = await listen(brokenApp);
  const broken = await request(b.port, "/api/live");
  ok("a broken feed answers JSON 500, not the page", broken.status === 500 && broken.json && broken.json.ok === false && !/<html/i.test(broken.text));
  const miss = await request(b.port, "/api/live/extra");
  ok("other paths fall through (404, not the page)", miss.status === 404);
  b.srv.close();
  srv.close();

  console.log("");
  if (fail) { console.log(fail + " check(s) failed, " + pass + " passed"); process.exit(1); }
  console.log("all " + pass + " live checks passed");
})();
