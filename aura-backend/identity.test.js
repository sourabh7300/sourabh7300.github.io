/* Identity checks: the card may only claim what the build keeps.

   Run: node identity.test.js
*/
"use strict";
const fs = require("fs");
const path = require("path");
const I = require("./identity");

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ok " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " — " + JSON.stringify(extra) : "")); }
}

/* the same vendor word list the answer guard uses, so the card cannot smuggle in a
   name the replies are forbidden to say */
const VENDOR = /\b(gpt-?[0-9o][\w.]*|chatgpt|gemini|claude|llama|qwen|mistral|codestral|nemotron|deepseek|phi-?[0-9]|gemma|openai|anthropic|nvidia)\b/i;

console.log("identity: the card is complete");
const c = I.card();
ok("name, edition and maker are set", c.name === "AURA" && !!c.edition && !!c.madeBy);
ok("a tagline says what it is", typeof c.tagline === "string" && c.tagline.length > 20, c.tagline);
ok("there are real pillars", c.pillars.length >= 6, c.pillars.length);
ok("the limits are stated too", c.limits.length >= 3, c.limits.length);
ok("the card carries no live counter", !("uptimeSec" in c) && !("lessons" in c) && !("node" in c), Object.keys(c));

console.log("\nidentity: every claim is kept by the build");
const gone = I.broken();
ok("each pillar names a file that exists", gone.length === 0, gone);

console.log("\nidentity: no vendor name leaks into the public text");
const text = [c.name, c.tagline, I.PROMPT].concat(c.pillars.map(p => p.what), c.limits).join(" ");
ok("the card names no model or lab", !VENDOR.test(text), (text.match(VENDOR) || [])[0]);
ok("the position line calls AURA independent", /independent assistant/i.test(I.PROMPT) && /not a wrapper/i.test(I.PROMPT));

console.log("\nidentity: the public route exists and is open");
const server = fs.readFileSync(path.join(__dirname, "server.js"), "utf8");
ok("server.js serves GET /v1/identity", /app\.get\("\/v1\/identity"/.test(server));
ok("/v1/identity is a public path", /req\.path === "\/v1\/identity"/.test(server));
ok("the prompt carries the position line", /IDENTITY\.PROMPT/.test(server));

console.log("\n" + (fail ? "FAILED " + fail + " (" + pass + " passed)" : "all " + pass + " checks passed"));
process.exit(fail ? 1 : 0);
