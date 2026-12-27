/* Test-only Firestore failure stub for the proof-page demo fallback.
   Load with `node -r ./demo-fs-fail.stub.js -r ./demo-route.stub.js server.js`.
   It replaces firebase-admin with a fake whose Firestore calls all reject, so
   the demo counter must fall back to memory and report that fallback through
   /health and /v1/demo/status. No keys, no network.

   Run through demo-route.test.js. */
"use strict";
const Module = require("module");
const origLoad = Module._load;

function down(what) {
  return new Error("simulated Firestore failure (" + what + ")");
}
async function fail(what) { throw down(what); }

const docRef = {
  get: () => fail("doc.get"),
  set: () => fail("doc.set"),
  update: () => fail("doc.update"),
  delete: () => fail("doc.delete")
};
const query = {
  where() { return query; },
  orderBy() { return query; },
  limit() { return query; },
  get: () => fail("query.get")
};
const collectionRef = {
  doc() { return docRef; },
  add: () => fail("collection.add"),
  where() { return query; },
  orderBy() { return query; },
  limit() { return query; },
  get: () => fail("collection.get")
};
const firestore = {
  collection() { return collectionRef; },
  doc() { return docRef; },
  runTransaction: () => fail("runTransaction"),
  batch() { return { set() {}, update() {}, delete() {}, commit: () => fail("batch.commit") }; },
  FieldValue: { increment: n => ({ __inc: n }), serverTimestamp: () => Date.now(), delete: () => ({}) },
  settings() {}
};
const auth = {
  verifyIdToken: () => fail("auth.verifyIdToken"),
  setCustomUserClaims: () => fail("auth.setCustomUserClaims"),
  getUser: () => fail("auth.getUser"),
  deleteUser: () => fail("auth.deleteUser"),
  createUser: () => fail("auth.createUser")
};
const fake = {
  credential: { cert: () => ({}) },
  initializeApp: () => ({}),
  auth: () => auth,
  firestore: Object.assign(function () { return firestore; }, { FieldValue: firestore.FieldValue })
};

Module._load = function (request, parent, isMain) {
  if (request === "firebase-admin") return fake;
  return origLoad.apply(this, arguments);
};
