/* Usage counter checks — memory mode, no network and no Firebase needed.

   Run: node metrics.test.js
*/
"use strict";
const fs = require("fs");
const path = require("path");
const M = require("./metrics");

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ok " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " — " + JSON.stringify(extra) : "")); }
}

const DAY1 = Date.UTC(2026, 11, 21, 10, 0, 0);
const DAY2 = Date.UTC(2026, 11, 22, 10, 0, 0);
let clock = DAY1;
const now = () => clock;

(async () => {
  console.log("metrics: no salt means opens count, users stay null");
  M._reset({ salt: "", now });
  await M.recordOpen("browser-aaaa-1111");
  await M.recordEvent("workbench");
  await M.recordEvent("voice");
  await M.recordAnswer();
  await M.recordAnswer();
  let s = await M.snapshot();
  ok("memory mode is reported with boot time", s.source === "memory" && s.since === new Date(DAY1).toISOString(), s.source + " " + s.since);
  ok("users is null without a salt", s.today.users === null && s.note && /METRICS_SALT/.test(s.note), s.today);
  ok("other counters add up", s.today.opens === 1 && s.today.workbenchOpens === 1 && s.today.voiceSessions === 1 && s.today.answers === 2, s.today);
  ok("no long token sits in the payload", !/[A-Za-z0-9_-]{40,}/.test(JSON.stringify(s)));

  console.log("\nmetrics: fallback salt derives stably from an existing server secret");
  ok("no secret means no fallback salt", M.deriveSalt("") === "" && M.deriveSalt("   ") === "");
  const ds1 = M.deriveSalt("fb-private-key-example"), ds2 = M.deriveSalt("fb-private-key-example"), ds3 = M.deriveSalt("another-secret");
  ok("fallback salt is stable and 64 hex chars", ds1 === ds2 && /^[a-f0-9]{64}$/.test(ds1), ds1);
  ok("fallback salt changes with the secret", ds1 !== ds3 && ds1 !== "fb-private-key-example");

  console.log("\nmetrics: one browser per day, with a salted hash");
  M._reset({ salt: "unit-test-salt", now });
  await M.recordOpen("browser-aaaa-1111");
  await M.recordOpen("browser-aaaa-1111");
  s = await M.snapshot();
  ok("the same browser counts once", s.today.users === 1 && s.today.opens === 2, s.today);
  await M.recordOpen("browser-bbbb-2222");
  s = await M.snapshot();
  ok("a second browser counts as a second user", s.today.users === 2, s.today);
  const raw = JSON.stringify(s);
  ok("raw day id is never in the response", raw.indexOf("browser-aaaa-1111") < 0 && raw.indexOf("browser-bbbb-2222") < 0);
  ok("hash differs from the raw id", M.hashDayId("browser-aaaa-1111") !== "browser-aaaa-1111" && M.hashDayId("browser-aaaa-1111").length === 64);
  ok("hash depends on the salt", (function () {
    M.configure({ salt: "other-salt" });
    const b = M.hashDayId("browser-aaaa-1111");
    M.configure({ salt: "unit-test-salt" });
    return b !== M.hashDayId("browser-aaaa-1111");
  })());

  console.log("\nmetrics: a new UTC day is a new count");
  clock = DAY2;
  await M.recordOpen("browser-aaaa-1111");
  s = await M.snapshot();
  ok("day key follows UTC", s.day === "2026-12-22", s.day);
  ok("yesterday keeps its row", s.today.day === "2026-12-22" && s.today.users === 1 && s.last30.length === 2, s.last30);
  ok("the first day's users do not leak into today", s.last30[0].day === "2026-12-21" && s.last30[0].users === 2, s.last30);
  ok("a day split is not linked by an id", s.note === undefined);

  console.log("\nmetrics: event rules and per-day rate limit");
  clock = DAY1;
  M._reset({ salt: "unit-test-salt", now });
  let r = await M.acceptEvent("answers", "browser-aaaa-1111");
  ok("answers cannot be sent by a browser", !r.ok && r.code === 400, r);
  r = await M.acceptEvent("open", "bad id with spaces!");
  ok("a malformed dayId is rejected", !r.ok && r.code === 400, r);
  r = await M.acceptEvent("workbench", "browser-aaaa-1111");
  ok("workbench is accepted", r.ok, r);
  r = await M.acceptEvent("voice", "browser-aaaa-1111");
  ok("voice is accepted", r.ok, r);
  r = await M.acceptEvent("open", "browser-aaaa-1111");
  ok("open is accepted", r.ok, r);
  let last = null;
  for (let i = 0; i < M.RATE_LIMIT; i++) last = await M.acceptEvent("workbench", "browser-cccc-3333");
  const over = await M.acceptEvent("workbench", "browser-cccc-3333");
  ok("the limit allows 120 events per browser day", last && last.ok, last);
  ok("the next event gets 429", !over.ok && over.code === 429, over);
  const other = await M.acceptEvent("workbench", "browser-dddd-4444");
  ok("another browser is not blocked by the first", other.ok, other);

  console.log("\nmetrics: proof page shows the newest 30 days only");
  clock = DAY1 + 40 * 86400000;
  await M.recordEvent("workbench");
  s = await M.snapshot();
  ok("old rows fall out of last30", s.last30.length <= 30 && s.last30.every((x) => x.day >= M.dayKey(clock - 29 * 86400000)), s.last30.length);
  ok("totals cover the listed rows", s.totals.workbenchOpens >= 1 && s.totals.users === undefined, s.totals);
  await M.cleanup();
  s = await M.snapshot();
  ok("cleanup drops days past retention", s.last30.length === 1 && s.last30[0].day === M.dayKey(clock), s.last30);

  console.log("\nmetrics: Firestore path uses increments and reports its source");
  clock = DAY1;
  const store = { days: new Map(), hashes: new Map() };
  const fakeFV = {
    increment: (n) => ({ __inc: n }),
    serverTimestamp: () => new Date(clock).toISOString()
  };
  function dayDoc(day) {
    if (!store.days.has(day)) store.days.set(day, { day: day, users: 0, opens: 0, answers: 0, workbenchOpens: 0, voiceSessions: 0, updatedAt: "" });
    return store.days.get(day);
  }
  function apply(day, patch) {
    const doc = dayDoc(day);
    Object.keys(patch || {}).forEach((k) => {
      const v = patch[k];
      if (v && typeof v === "object" && typeof v.__inc === "number") doc[k] = (doc[k] || 0) + v.__inc;
      else if (k !== "day") doc[k] = v;
    });
    doc.day = day;
  }
  const docRef = (day) => ({
    id: day,
    collection: (sub) => ({
      doc: (hash) => ({
        create: async (val) => {
          const set = store.hashes.get(day) || new Set();
          if (set.has(hash)) { const e = new Error("already exists"); e.code = 6; throw e; }
          set.add(hash); store.hashes.set(day, set);
          return val;
        }
      }),
      limit: () => ({ get: async () => ({ docs: [] }) })
    }),
    set: async (patch) => { apply(day, patch); return true; },
    delete: async () => { store.days.delete(day); return true; }
  });
  const col = () => ({
    doc: (id) => docRef(id),
    where: (field, op, val) => ({
      limit: () => ({
        get: async () => ({
          docs: Array.from(store.days.values()).filter((d) => op === ">=" ? d.day >= val : d.day < val).map((d) => ({ id: d.day, data: () => d, ref: docRef(d.day) }))
        })
      }),
      get: async () => ({
        docs: Array.from(store.days.values()).filter((d) => op === ">=" ? d.day >= val : d.day < val).map((d) => ({ id: d.day, data: () => d, ref: docRef(d.day) }))
      })
    })
  });
  const fakeDb = { collection: () => col() };
  M._reset({ salt: "unit-test-salt", now, getDb: () => fakeDb, getFieldValue: () => fakeFV });
  await M.recordOpen("browser-aaaa-1111");
  await M.recordOpen("browser-aaaa-1111");
  await M.recordAnswer();
  s = await M.snapshot();
  ok("source reports firestore", s.source === "firestore" && s.since === "2026-12-21T00:00:00.000Z", [s.source, s.since]);
  ok("Firestore keeps the unique user count", s.today.users === 1 && s.today.opens === 2 && s.today.answers === 1, s.today);
  ok("the daily subcollection stores hashes only", store.hashes.get("2026-12-21").size === 1 && Array.from(store.hashes.get("2026-12-21"))[0].length === 64);
  await M.recordOpen("browser-aaaa-1111");
  s = await M.snapshot();
  ok("a repeated open does not increment users again", s.today.users === 1 && s.today.opens === 3, s.today);
  const failing = { collection: () => ({ doc: () => ({ set: async () => { throw new Error("db down"); } }) }) };
  M._reset({ salt: "unit-test-salt", now, getDb: () => failing, getFieldValue: () => fakeFV });
  await M.recordAnswer();
  s = await M.snapshot();
  ok("a database failure falls back to memory since boot", s.source === "memory" && s.since === new Date(DAY1).toISOString() && s.today.answers === 1, [s.source, s.since, s.today]);

  console.log("\nroute: server.js exposes the public read and the gated event route");
  const server = fs.readFileSync(path.join(__dirname, "server.js"), "utf8");
  ok("server.js serves GET /v1/metrics", /app\.get\("\/v1\/metrics"/.test(server));
  ok("/v1/metrics is a public path", /req\.path === "\/v1\/metrics"/.test(server));
  ok("server.js serves POST /v1/metrics/event", /app\.post\("\/v1\/metrics\/event"/.test(server));
  ok("event route is not in the public path list", !/req\.path === "\/v1\/metrics\/event"/.test(server));
  ok("server.js records answers on chat delivery", /METRICS\.recordAnswer/.test(server));
  ok("server.js configures the salt from METRICS_SALT with a derived fallback", /METRICS_SALT/.test(server) && /function metricsSalt/.test(server) && /METRICS\.deriveSalt\(process\.env\.FB_PRIVATE_KEY/.test(server));
  ok("server.js calls the retention cleanup", /METRICS\.cleanup/.test(server));
  ok("/v1/metrics/event stays behind the origin gate", /if \(!okOrigin && !okSecret && !okSquad/.test(server) && server.indexOf('app.post("/v1/metrics/event"') > server.indexOf('if (!okOrigin && !okSecret && !okSquad'));

  const hook = fs.readFileSync(path.join(__dirname, "..", "hook.html"), "utf8");
  ok("hook helper sends open/workbench/voice events", /__auraMetric/.test(hook) && /\/v1\/metrics\/event/.test(hook) && /__auraCountWorkbench/.test(hook) && /__auraCountVoice/.test(hook));
  ok("hook helper keeps one day id per UTC day", /aura_day_id_v1/.test(hook) && /toISOString\(\)\.slice\(0, 10\)/.test(hook));
  ok("hook helper uses keepalive and fails silently", /keepalive: true/.test(hook) && !/__auraMetric[\s\S]{0,700}retry/.test(hook));
  const proof = fs.readFileSync(path.join(__dirname, "..", "proof.html"), "utf8");
  ok("proof page shows the four counters", ["Real usage, no names", "mUsers", "mAnswers", "mWorkbench", "mVoice", "/v1/metrics"].every((x) => proof.indexOf(x) >= 0));
  ok("proof page falls back honestly when asleep", /backend asleep — usage numbers unavailable/.test(proof));
  const privacy = fs.readFileSync(path.join(__dirname, "..", "privacy-policy.html"), "utf8");
  ok("privacy policy names the day id, the hash and 90 days", /aura_day_id_v1/.test(privacy) && /90 days/.test(privacy) && /hashes it/.test(privacy));

  console.log("\n" + (fail ? "FAILED " + fail + " (" + pass + " passed)" : "all " + pass + " checks passed"));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("metrics.test crash:", e); process.exit(1); });
