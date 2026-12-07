/* AURA knowledge lane: the numbers must come from the dataset, every time, and the lane
   must stay out of questions it has no data for. Run: node knowledge.test.js */
"use strict";
const K = require("./knowledge");
const DATA = require("./knowledge-data.json");

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? "  \u2192 " + extra : "")); }
};

console.log("\nknowledge: the dataset is real");
ok("at least the original 40 business models are loaded", K.ideas().length >= 40, K.ideas().length);
/* expanded 7 Dec 2026: 12 more models and 5 more schemes, so the dataset keeps growing */
ok("the expansion added the new models", K.ideas().length >= 52, K.ideas().length);
ok("funding schemes are loaded", K.schemes().length >= 12, K.schemes().length);
ok("new scheme records are recognisable", /PMFME|Food Processing/.test(String((K.answer("PMFME subsidy kitni milti hai") || {}).text || "")));
ok("every idea has a real start cost", K.ideas().every(i => Number(i.cost) > 0));
ok("every idea has a success rate", K.ideas().every(i => Number(i.success) > 0 && Number(i.success) <= 100));
ok("every scheme says how to apply or what it covers", K.schemes().every(s => s.apply || s.detail));
ok("the data file records where it came from", typeof DATA.built === "string");

console.log("\nknowledge: answers use those numbers");
const kitchen = K.answer("cloud kitchen me kitna paisa lagta hai");
ok("a spoken idea name reaches the record", kitchen && kitchen.kind === "idea", kitchen && kitchen.kind);
ok("the start cost is the dataset's cost", /2\u20136 L/.test(kitchen.text), kitchen && kitchen.text.split("\n")[0]);
ok("the success rate is the dataset's rate", /62% success/.test(kitchen.text));
const pune = K.answer("cloud kitchen in Pune");
ok("a city in the question adds city fit", /Pune 90%/.test(pune.text), pune && pune.text);
const tiffin = K.answer("tiffin business profit");
ok("a spoken alias reaches the same record", tiffin && /Cloud Kitchen/.test(tiffin.text));
ok("break-even is stated in the unit's own terms", /orders a day/.test(tiffin.text), tiffin && tiffin.text);

console.log("\nknowledge: funding");
const mudra = K.answer("Mudra loan kitne tak milta hai");
ok("a scheme is recognised by name", mudra && mudra.kind === "funding");
ok("its limit comes from the dataset", /\u20b950k \u2013 10L/.test(mudra.text), mudra && mudra.text);
ok("it says how to apply", /Apply:/.test(mudra.text));
const cgt = K.answer("CGTMSE kya hai");
ok("a guarantee scheme is not invented", cgt && /Collateral cover/.test(cgt.text));
const funding = K.answer("business ke liye funding kaise mile");
ok("a general funding question lists the real options", funding && /PMEGP/.test(funding.text) && /JanSamarth/.test(funding.text));

console.log("\nknowledge: budget and city");
const lakh = K.answer("1 lakh ke andar kaunsa business start karu");
ok("a budget question waits for the number", lakh && lakh.kind === "budget");
const suggested = K.ideas().filter(i => lakh.text.includes(i.name));
ok("it suggests something", suggested.length === 3, suggested.length);
ok("nothing whose top of range is over the budget is suggested",
  suggested.every(i => K.costCeil(i) <= 100000), suggested.map(i => i.name + " " + K.costCeil(i)).join(", "));
const indore = K.answer("Indore me best business kya hai");
ok("a city question ranks by that city's fit", indore && indore.kind === "city" && /Indore/.test(indore.text));

console.log("\nknowledge: it stays out of everything else");
ok("a coding question is not answered here", K.answer("What is a Python decorator?") === null);
ok("a question about AURA itself is not answered here", K.answer("AURA kaise kaam karta hai?") === null);
ok("a greeting is not answered here", K.answer("hello") === null);
ok("an empty question is not answered here", K.answer("") === null);

console.log("\nknowledge: money formatting");
ok("lakh formatting", K.money(360000) === "\u20b93.6 lakh", K.money(360000));
ok("thousand formatting", K.money(60000) === "\u20b960k", K.money(60000));
ok("crore formatting", K.money(10000000) === "\u20b91 crore", K.money(10000000));

console.log("");
if (fail) { console.log(fail + " check(s) failed, " + pass + " passed"); process.exit(1); }
console.log("all " + pass + " knowledge checks passed");
