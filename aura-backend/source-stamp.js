/* ============ SOURCE STAMP — which code is actually running ============

   A build marker written by hand ("squad-v37") stops matching the code the moment
   somebody edits a file, and an env var can hold any value at all. This stamp is
   computed from the bytes of the backend sources: the same files, the same order,
   one SHA-256. The mirror copies those bytes unchanged, so the deployed process and
   this repo print the same stamp until a file differs.

   `check-live-build.js` compares the two, and publish-all runs the same check after
   a Render restart, so a stale deploy is named in one line instead of found by a
   user later.
   ============================================================================ */
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/* Files the backend writes at runtime, never source. They change on every host and
   hold live state (study-memory.json is the learner's own practice history), so they
   must not enter the stamp or the mirror: hashing one made the live stamp differ from
   this repo for no code change, and the mirror copied the owner's local history into
   the public portfolio repo (found 31 Dec 2026). */
const RUNTIME_ONLY = ["study-memory.json"];

/* the set the backend mirror copies: .js and .json, no dotfiles, no logs, no runtime files */
function isSource(f) {
  return /\.(js|json)$/.test(f) && !/^\./.test(f) && !/\.log$/.test(f) && RUNTIME_ONLY.indexOf(f) < 0;
}

function fileList(dir) {
  return fs.readdirSync(dir || __dirname)
    .filter(isSource)
    .sort();
}

/* line endings are not content: Windows writes CRLF, git stores LF, and Render
   checks out the LF copy. Hashing raw bytes made the live stamp differ from the
   repo when only the ending differed (found 10 Dec 2026 by publish-all). */
function hashBytes(buf) {
  return Buffer.from(String(buf).replace(/\r\n/g, "\n"));
}

function stamp(dir) {
  const root = dir || __dirname;
  const h = crypto.createHash("sha256");
  for (const f of fileList(root)) {
    h.update(f);
    h.update("\0");
    h.update(hashBytes(fs.readFileSync(path.join(root, f))));
    h.update("\0");
  }
  return h.digest("hex").slice(0, 16);
}

module.exports = { stamp, fileList, hashBytes, isSource, RUNTIME_ONLY };
