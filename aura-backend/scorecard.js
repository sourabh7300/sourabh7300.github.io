/* ============ AURA SCORECARD — the numbers a sponsor can check ============

   A sponsor does not read a claim, they read a number and a command that proves it.
   This file composes the facts the build already has into one public object: the
   product-layer benchmark, the capability ledger, and the few live counters. It is
   pure: no key, no network, no time, so a test can pin it.

   The `claims` list is the honest part. Each claim names the command that proves
   it, so a reader never has to trust this page. Do not add a claim without a
   command, and do not add a number that no test prints.
   ============================================================================ */
"use strict";

const FLOOR = 90;
const BACKEND = "https://aura-backend-jomj.onrender.com";

function num(v, d) {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

function build(input) {
  const i = (input && input.identity) || {};
  const b = (input && input.benchmark) || {};
  const c = (input && input.capabilities) || {};
  const h = (input && input.health) || {};

  const pass = num(b.pass, 0), total = num(b.total, 0);
  const percent = total ? num(b.percent, Math.round((pass / total) * 100)) : 0;

  return {
    name: String(i.name || "AURA"),
    tagline: String(i.tagline || ""),
    edition: String(i.edition || ""),
    what: "A voice-first, multimodal assistant with a guard, a memory and a proof for each claim.",
    score: {
      area: "product layer",
      pass, total, percent,
      grade: String(b.grade || (percent >= 95 ? "A+" : percent >= 90 ? "A" : percent >= 80 ? "B" : "C")),
      floor: num(b.floor, FLOOR),
      note: "Not a model benchmark: the weights are rented. These cases test the layer this build owns."
    },
    capabilities: {
      live: num(c.live, 0),
      total: num(c.total, 0),
      off: Array.isArray(c.off) ? c.off.slice(0, 8) : []
    },
    live: {
      keysLive: num(h.keysLive, 0),
      lessons: num(h.lessons, 0),
      uptimeSeconds: num(h.uptime, 0),
      srcBuild: String(h.srcBuild || ""),
      started: String(h.started || "")
    },
    /* each claim carries the command that proves it: a sponsor can run it */
    claims: [
      { claim: "The answer guard rejects a vendor self-introduction", check: "node aura-backend/benchmark.js" },
      { claim: "Every suite passes before a deploy", check: "node verify.js" },
      { claim: "The code that answers is the code in the repo", check: "node aura-backend/check-live-build.js" },
      { claim: "Only these capabilities are live right now", check: "curl " + BACKEND + "/v1/capabilities" },
      { claim: "The identity card names no model or lab", check: "node aura-backend/identity.test.js" },
      { claim: "A corrected answer teaches the next one", check: "node aura-backend/lessons-route.test.js" }
    ]
  };
}

module.exports = { build, FLOOR, BACKEND };
