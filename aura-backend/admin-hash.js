/* Make the hash that gates /admin.
     node admin-hash.js 'a long password you will remember'
   Prints one line: paste it into the service's ADMIN_PASSWORD_HASH env var and
   redeploy. The password itself is never stored anywhere by this tool. */
"use strict";

const { hashPassword } = require("./admin");

const pw = process.argv.slice(2).join(" ");
if (!pw) {
  console.error("usage: node admin-hash.js '<password>'");
  process.exit(1);
}
if (pw.length < 12) {
  console.error("Use at least 12 characters — this page controls the whole service.");
  process.exit(1);
}
console.log(hashPassword(pw));
