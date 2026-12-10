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

/* the set the backend mirror copies: .js and .json, no dotfiles, no logs */
function fileList(dir) {
  return fs.readdirSync(dir)
    .filter((f) => /\.(js|json)$/.test(f) && !/^\./.test(f) && !/\.log$/.test(f))
    .sort();
}

function stamp(dir) {
  const root = dir || __dirname;
  const h = crypto.createHash("sha256");
  for (const f of fileList(root)) {
    h.update(f);
    h.update("\0");
    h.update(fs.readFileSync(path.join(root, f)));
    h.update("\0");
  }
  return h.digest("hex").slice(0, 16);
}

module.exports = { stamp, fileList };
