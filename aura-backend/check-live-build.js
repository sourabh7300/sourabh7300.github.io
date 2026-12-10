/* ============ CHECK LIVE BUILD — is the host serving this repo? ============

   The live backend reports `srcBuild`, a stamp of the source bytes it loaded
   (source-stamp.js). This script computes the same stamp from this repo and
   compares. A mismatch means the deploy did not land, or the mirror is stale.

   Run:  node check-live-build.js
         node check-live-build.js --url http://127.0.0.1:8888
   Exit: 0 match, 1 drift or unreachable, 2 bad answer from the host.
   ============================================================================ */
"use strict";

const { stamp } = require("./source-stamp");
const DEFAULT_URL = "https://aura-backend-jomj.onrender.com";

function compare(local, health) {
  const live = health && typeof health.srcBuild === "string" ? health.srcBuild : "";
  return {
    local,
    live,
    match: !!live && live === local,
    started: (health && health.started) || "",
    build: (health && health.build) || ""
  };
}

async function run(url) {
  const local = stamp();
  let health;
  try {
    const r = await fetch(String(url || DEFAULT_URL) + "/health", { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) { console.error("live build: /health answered " + r.status); return 2; }
    health = await r.json();
  } catch (e) {
    console.error("live build: cannot reach " + (url || DEFAULT_URL) + " — " + (e && e.message));
    return 1;
  }
  const c = compare(local, health);
  if (c.match) {
    console.log("live build matches this repo · " + c.local + " · started " + (c.started || "?"));
    return 0;
  }
  console.log("LIVE BUILD IS NOT THIS REPO");
  console.log("  repo: " + c.local);
  console.log("  live: " + (c.live || "(no srcBuild — the host runs a build before the stamp existed)"));
  console.log("  live started: " + (c.started || "?") + " · live build label: " + (c.build || "?"));
  console.log("  fix: node publish-all.js   (the backend mirror is what Render runs)");
  return 1;
}

if (require.main === module) {
  const i = process.argv.indexOf("--url");
  /* set the code and let Node leave on its own: calling process.exit() while the
     fetch socket closes aborted the process on Windows (libuv assertion, status 127) */
  run(i >= 0 ? process.argv[i + 1] : "").then((code) => { process.exitCode = code; });
}

module.exports = { compare, run };
