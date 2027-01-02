/* Owner-scoped lesson memory (roadmap Phase 4).

   The ring itself is unit-tested in answer-guard.test.js. This file tests the new
   store half with an in-memory fake account database: an owner's lesson is written to
   the owner's own document, a fresh module (a simulated restart) reads it back, the
   default scope never writes anything, malformed rows are dropped, and forget() clears
   the memory copy after a purge.

   Run: node lessons-persist.test.js        (no keys, no network)
*/
"use strict";

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ok " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " — " + JSON.stringify(extra) : "")); }
}

/* minimal Firestore stand-in: collection("aura_users").doc(uid).get()/set(merge) */
function fakeDb() {
  const docs = new Map();
  return {
    docs,
    collection(name) {
      if (name !== "aura_users") return { doc: () => ({ get: async () => ({ exists: false }), set: async () => {} }) };
      return {
        doc(uid) {
          const id = String(uid);
          return {
            async get() {
              return docs.has(id) ? { exists: true, data: () => JSON.parse(JSON.stringify(docs.get(id))) } : { exists: false, data: () => ({}) };
            },
            async set(data, opts) {
              const cur = (opts && opts.merge && docs.has(id)) ? docs.get(id) : {};
              docs.set(id, Object.assign({}, cur, JSON.parse(JSON.stringify(data))));
            }
          };
        }
      };
    }
  };
}

function freshModule() {
  const p = require.resolve("./lessons");
  delete require.cache[p];
  return require("./lessons");
}

(async () => {
  console.log("lessons persist: the owner's lessons survive a restart");
  const L = freshModule();
  const db = fakeDb();
  ok("nothing stored for a fresh owner", await L.loadOwner(db, "owner-1", true) === 0);
  ok("a lesson is remembered for the owner", L.remember({ ask: "tum kaun ho bhai", bad: "Main hoon Nemotron", good: "Main AURA hoon" }, "owner-1"));
  ok("the owner ring finds it", !!L.find("tum kaun ho, kisne banaya", "owner-1"));
  ok("the default ring does not borrow an owner's lesson", !L.find("tum kaun ho, kisne banaya"));
  ok("saveOwner writes the owner's account document", L.saveOwner(db, "owner-1") === true);
  const doc = db.docs.get("owner-1");
  ok("the document holds one lesson and a write time", doc && Array.isArray(doc.lessons) && doc.lessons.length === 1 && typeof doc.lessonsAt === "number", doc);
  ok("no anonymous lesson is written by the owner save", (() => {
    L.remember({ ask: "delhi me gym membership cost", bad: "bad anon draft", good: "good anon answer" });
    L.saveOwner(db, "owner-1");
    return db.docs.get("owner-1").lessons.every((r) => !/gym/i.test(r.ask));
  })());

  console.log("\nlessons persist: a new process reads the document back");
  const L2 = freshModule();
  ok("before load a fresh process knows nothing", L2.stats().lessons === 0);
  const n = await L2.loadOwner(db, "owner-1", true);
  ok("loadOwner hydrates one lesson", n === 1, n);
  ok("the restored lesson answers a matching question", /Main AURA hoon/.test(L2.block("tum kaun ho, kisne banaya", "owner-1")));
  ok("the restored lesson stays owner-scoped", L2.block("tum kaun ho, kisne banaya") === "");
  ok("a second load inside the throttle window skips the read", await L2.loadOwner(db, "owner-1") === 0);

  console.log("\nlessons persist: purge and bad rows");
  ok("forget clears the owner ring", L2.forget("owner-1") === true && L2.block("tum kaun ho, kisne banaya", "owner-1") === "" && !L2.stats().owners);
  const now = Date.now();
  const dirty = db.collection("aura_users").doc("owner-2");
  await dirty.set({ lessons: [
    { ask: "valid question about photosynthesis", bad: "bad draft here", good: "good answer here", at: now, n: 2 },
    null,
    { ask: "", bad: "x", good: "y", at: now },
    { ask: "same bad and good", bad: "same text", good: "same text", at: now },
    { ask: "too old lesson about photosynthesis", bad: "old bad", good: "old good", at: now - 9 * 24 * 60 * 60 * 1000 },
    { ask: "future time lesson", bad: "future bad", good: "future good", at: now + 60 * 60 * 1000 },
    { ask: "x".repeat(900), bad: "b".repeat(900), good: "g".repeat(900), at: now, n: "NaN" }
  ] }, { merge: true });
  const L3 = freshModule();
  const got = await L3.loadOwner(db, "owner-2", true);
  ok("only the clean rows are restored", got === 2, got);
  ok("an oversized row is cut to the text caps", L3.snapshot("owner-2").some((r) => r.ask.length === 400 && r.bad.length === 700 && r.good.length === 700));
  ok("a junk n becomes 1", L3.snapshot("owner-2").find((r) => r.ask.length === 400).n === 1);
  ok("another owner's ring is separate", L3.find("tum kaun ho, kisne banaya", "owner-1") === null);
  ok("a failing database never throws from load or save", await L3.loadOwner({ collection() { throw new Error("down"); } }, "owner-3", true) === 0 && L3.saveOwner({ collection() { throw new Error("down"); } }, "owner-3") === false);

  console.log("\nlessons persist: existing default behaviour is unchanged");
  const L4 = freshModule();
  L4.remember({ ask: "explain the photosynthesis process", bad: "I am a language model", good: "I am AURA" });
  ok("default remember/find/block still work", L4.stats().lessons === 1 && /I am AURA/.test(L4.block("explain the photosynthesis process")));
  ok("default reset clears everything", (L4.reset(), L4.stats().lessons === 0 && L4.stats().owners === 0));

  console.log("\n" + (fail ? "FAILED " + fail + " (" + pass + " passed)" : "all " + pass + " checks passed"));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("harness error:", e && e.message); process.exit(2); });
