/* Source stamp checks: the stamp must follow the bytes, and the live comparison must
   name a real mismatch instead of guessing.

   Run: node source-stamp.test.js
*/
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const S = require("./source-stamp");
const C = require("./check-live-build");

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ok " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " — " + JSON.stringify(extra) : "")); }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aura-stamp-"));
fs.writeFileSync(path.join(tmp, "a.js"), "const a = 1;\n");
fs.writeFileSync(path.join(tmp, "b.json"), '{"b":2}\n');
fs.writeFileSync(path.join(tmp, "boot.log"), "noise\n");
fs.writeFileSync(path.join(tmp, ".hidden.js"), "hidden\n");
fs.writeFileSync(path.join(tmp, "notes.txt"), "ignored\n");
fs.writeFileSync(path.join(tmp, "study-memory.json"), '{"memory":[{"topic":"old"}]}\n');

console.log("source stamp: it follows the bytes");
const s1 = S.stamp(tmp);
ok("same files give the same stamp", s1 === S.stamp(tmp) && /^[0-9a-f]{16}$/.test(s1), s1);
ok("only .js and .json are counted", S.fileList(tmp).join(",") === "a.js,b.json", S.fileList(tmp));
ok("runtime state is not source", S.isSource("study-memory.json") === false && S.isSource("a.js") === true && S.isSource("knowledge-data.json") === true);
fs.writeFileSync(path.join(tmp, "study-memory.json"), '{"memory":[{"topic":"new"}]}\n');
ok("a changed runtime file does not change the stamp", S.stamp(tmp) === s1);
ok("a log and a hidden file do not change it", s1 === S.stamp(tmp));
fs.writeFileSync(path.join(tmp, "a.js"), "const a = 2;\n");
ok("one changed byte gives a new stamp", S.stamp(tmp) !== s1);
const s2 = S.stamp(tmp);
fs.writeFileSync(path.join(tmp, "c.js"), "const c = 3;\n");
ok("a new module gives a new stamp", S.stamp(tmp) !== s2);

console.log("\nline endings are not content");
const crlf = path.join(tmp, "crlf.js");
fs.writeFileSync(crlf, "const x = 1;\r\nconst y = 2;\r\n");
const withCrlf = S.stamp(tmp);
fs.writeFileSync(crlf, "const x = 1;\nconst y = 2;\n");
ok("CRLF and LF give the same stamp", S.stamp(tmp) === withCrlf);
ok("hashBytes folds CRLF", S.hashBytes(Buffer.from("a\r\nb")).toString() === "a\nb");

console.log("\nlive build: match and drift are named");
ok("the same stamp is a match", C.compare("abc", { srcBuild: "abc", started: "t" }).match === true);
ok("an older live stamp is drift", C.compare("abc", { srcBuild: "old" }).match === false);
ok("a host without a stamp is drift", C.compare("abc", { build: "squad-v47" }).match === false);
ok("the answer keeps both values and the start time",
  JSON.stringify(C.compare("abc", { srcBuild: "old", started: "t", build: "b" })) === JSON.stringify({ local: "abc", live: "old", match: false, started: "t", build: "b" }));
ok("no health answer is drift, not a crash", C.compare("abc", null).match === false);

console.log("\nthis repo has a stamp");
const here = S.stamp();
ok("the backend stamp is stable and 16 hex chars", here === S.stamp() && /^[0-9a-f]{16}$/.test(here), here);
ok("this repo's runtime memory file is not hashed", S.fileList().indexOf("study-memory.json") < 0, S.fileList().filter(f => /memory/.test(f)));
for (const mirror of ["../publish-all.js", "../deploy.js"]) {
  const text = fs.readFileSync(path.join(__dirname, mirror), "utf8");
  ok(mirror + " uses the one source rule (never copies runtime state)", /source-stamp/.test(text) && /isSource|RUNTIME_ONLY/.test(text));
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log("\n" + (fail ? "FAILED " + fail + " (" + pass + " passed)" : "all " + pass + " checks passed"));
process.exit(fail ? 1 : 0);
