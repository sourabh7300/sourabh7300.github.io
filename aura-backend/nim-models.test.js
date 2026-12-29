/* Checks the NVIDIA NIM model ladder with no key and no network.
   Run: node aura-backend/nim-models.test.js

   Why this exists: \"nvidia/nemotron-3-super-120b-a12b\" was retired (HTTP 410) while
   server.js still shipped it in five fallback lists and the squad brain loop forgot
   the thinking:false flag, so the live brain read \"empty completion at cap 1200\".
   These checks keep one Ladder constant, forbid retired ids and prove /v1/models and
   key-health can see a retired NIM id. */
"use strict";
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "server.js"), "utf8");
const kh = fs.readFileSync(path.join(__dirname, "..", "tools", "key-health.js"), "utf8");
const verify = fs.readFileSync(path.join(__dirname, "..", "verify.js"), "utf8");

let fails = 0;
function ok(name, cond) {
  if (cond) { console.log("ok   " + name); return; }
  console.log("FAIL " + name); fails++;
}

/* 1 — no retired NIM id is hard-coded anywhere in the backend */
ok("retired nemotron-3-super-120b id is gone from server.js", !/nemotron-3-super-120b/.test(src));
const nimIds = src.match(/nvidia\/nemotron-[a-z0-9.\-]+/g) || [];
ok("only the three NIM_MODELS defaults name a nemotron id", nimIds.length === 3, nimIds.join(", "));
ok("no duplicate nemotron id", new Set(nimIds).size === 3);

/* 2 — the ladder is one constant, not five copied arrays */
ok("NIM_MODELS is defined with the three live ids", /const NIM_MODELS = \[/.test(src) &&
  /nvidia\/nemotron-3\.5-lightning-30b-a3b/.test(src) &&
  /nvidia\/nemotron-3\.5-super-vl-120b-a12b/.test(src) &&
  /nvidia\/nemotron-3-ultra-550b-a55b/.test(src));
const loops = src.match(/for \(const (?:model|nimModel) of (?:\[[^\]]*nvidia\/nemotron|NIM_MODELS)/g) || [];
ok("every NIM fallback loop walks NIM_MODELS", loops.length >= 4 && loops.every(x => /NIM_MODELS$/.test(x)), loops.length + " loops");
ok("nimPick uses NIM_MODELS instead of a literal list", /const nimPick = \/LIVE WEB RESULTS\/\.test\(JSON\.stringify\(messages\)\)\s*\r?\n\s*\? \[NIM_MODELS\[1\], NIM_MODELS\[0\], NIM_MODELS\[2\]\]\s*\r?\n\s*: NIM_MODELS;/.test(src));

/* 3 — the squad brain asks for thinking off and retries plain on 400 */
ok("squad brain NIM calls send thinking:false", /let r = await nimAsk\(\{ chat_template_kwargs: \{ thinking: false \} \}\);/.test(src));
ok("squad brain retries plain when the flag is rejected", /if \(r\.status === 400\) r = await nimAsk\(\{\}\);/.test(src));

/* 4 — the catalogue probe is cached hourly and sends the key only when present */
ok("nimModels caches the provider list for an hour", /let nimCache = \{ at: 0, ids: \[\], status: 0, err: "" \};/.test(src) && /3600_000/.test(src));
ok("nimModels sends the Bearer key only when configured", /headers: NVIDIA_NIM_KEY \? \{ "Authorization": "Bearer " \+ NVIDIA_NIM_KEY \} : \{\}/.test(src));
ok("the server warms the NIM catalogue at boot", /nimModels\(\)\.catch\(\(\) => \{\}\);/.test(src));

/* 5 — the drift is visible: /v1/models reports the nim lane, key-health warns on it */
ok("/v1/models compares the nim lane with the provider list", /await lane\("nim", NIM_MODELS, nimModels\);/.test(src));
ok("key-health reads lanes.nim", /lanes\.nim/.test(kh));
ok("key-health warns (not fails) on retired nim ids", /WARN nim model list has retired ids/.test(kh));
ok("nim-models suite runs in verify.js", /nim-models\.test\.js/.test(verify));

/* 6 — an unchecked lane names its cause, never a shrug, and never a key */
ok("nimModels records the probe status", /let nimCache = \{ at: 0, ids: \[\], status: 0, err: "" \};/.test(src));
ok("groqModels records the probe failure without the key", /let groqCache = \{ at: 0, ids: \[\], status: 0, err: "" \};/.test(src) && /replace\(\/gsk_\[A-Za-z0-9_-\]\+\/g, "\[redacted\]"\)/.test(src));
ok("/v1/models puts the probe cause in the lane note", /provider probe failed: " \+ whyAnswer/.test(src) && /provider probe failed: " \+ whyNim/.test(src));
ok("key-health prints the lane note when a lane is unchecked", /not checked" \+ \(x && x\.note/.test(kh));

console.log(fails ? "\n" + fails + " check(s) failed" : "\nnim model ladder OK");
process.exit(fails ? 1 : 0);
