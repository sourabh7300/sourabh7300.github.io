/* AURA's business knowledge lane.

   The chat brain is good at explaining, but a cost, a success rate or a scheme limit is
   not an opinion — it is a number somebody wrote down. This module serves those numbers
   from the dataset that already exists and was written by hand for IdeaVeda (40 business
   models with real costs and city fit, 7 funding schemes with amount, rate and how to
   apply). Nothing here is generated: if the data does not hold the answer, this lane
   returns null and the normal brain answers.

   Rule for the user: a fact from here is labelled "verified dataset" in the answer meta,
   so a number on screen can always be traced back to data, not to a model. */
"use strict";

const DATA = require("./knowledge-data.json");
const IDEAS = Array.isArray(DATA.ideas) ? DATA.ideas : [];
const SCHEMES = Array.isArray(DATA.schemes) ? DATA.schemes : [];

const norm = (s) => String(s == null ? "" : s).toLowerCase()
  .replace(/[^a-z0-9\u20b9 ]+/g, " ")
  .replace(/\s+/g, " ")
  .trim();

function money(n) {
  const v = Number(n) || 0;
  if (v >= 1e7) return "\u20b9" + (v / 1e7).toFixed(v % 1e7 === 0 ? 0 : 1) + " crore";
  if (v >= 1e5) return "\u20b9" + (v / 1e5).toFixed(v % 1e5 === 0 ? 0 : 1) + " lakh";
  if (v >= 1e3) return "\u20b9" + Math.round(v / 1e3) + "k";
  return "\u20b9" + v;
}

const STOP = new Set(["the", "and", "for", "with", "ka", "ki", "ke", "me", "mein", "hai", "ho", "kya", "kaun", "kitna", "kitni", "how", "much", "what", "which", "business", "idea", "start", "startup", "cost", "rate", "india"]);

function tokens(s) {
  return norm(s).split(" ").filter(w => w.length > 2 && !STOP.has(w));
}

function cityIn(q) {
  const t = " " + norm(q) + " ";
  for (const idea of IDEAS) {
    for (const city of Object.keys(idea.cityFit || {})) {
      if (t.includes(" " + norm(city) + " ")) return city;
    }
  }
  return "";
}

/* spoken names: people say "tiffin" or "tuition", not the full dataset title */
const ALIASES = [
  ["tiffin", "cloud-kitchen"], ["dabba", "cloud-kitchen"], ["khana", "cloud-kitchen"],
  ["tuition", "coaching"], ["coaching", "coaching"], ["institute", "coaching"],
  ["freelancing", "freelance"], ["freelancer", "freelance"], ["upwork", "freelance"],
  ["kirana", "reselling"], ["whatsapp", "reselling"],
  ["solar", "solar"], ["gym", "gym"], ["salon", "salon"]
];

function findIdea(q) {
  const t = " " + norm(q) + " ";
  for (const [word, id] of ALIASES) {
    if (t.includes(" " + word) || norm(q).startsWith(word)) {
      const hit = IDEAS.find(i => i.id === id || i.id.startsWith(id + "-") || norm(i.name).includes(id));
      if (hit) return hit;
    }
  }
  let best = null, bestScore = 0;
  for (const idea of IDEAS) {
    const words = tokens(idea.name);
    if (!words.length) continue;
    let hit = 0;
    words.forEach(w => { if (t.includes(" " + w)) hit += 1; });
    if (!hit) continue;
    /* most names carry a tail ("Cloud Kitchen / Tiffin", "Coaching / Skill Institute"),
       and people say the front of the name. So 60% of the name's words is a match, but
       one ordinary word alone ("kitchen", "institute") is not. */
    const need = Math.max(1, Math.ceil(words.length * 0.6));
    if (hit < need) continue;
    const score = hit / words.length + (hit === words.length ? 1 : 0);
    if (score > bestScore) { best = idea; bestScore = score; }
  }
  return best;
}

function findScheme(q) {
  const t = norm(q);
  if (/\bmudra\b/.test(t)) return SCHEMES.find(s => s.id === "mudra");
  if (/\bpmegp\b/.test(t)) return SCHEMES.find(s => s.id === "pmegp");
  if (/surya|solar|rooftop/.test(t)) return SCHEMES.find(s => s.id === "surya");
  if (/stand ?up/.test(t)) return SCHEMES.find(s => s.id === "standup");
  if (/nabard|agri|kisan/.test(t)) return SCHEMES.find(s => s.id === "nabard");
  if (/cgtmse|collateral|guarantee/.test(t)) return SCHEMES.find(s => s.id === "cgtsme");
  if (/startup india|tax holiday/.test(t)) return SCHEMES.find(s => s.id === "startup-india");
  return SCHEMES.find(s => t.includes(norm(s.name))) || null;
}

const FUNDING_RE = /\b(loan|loans|funding|fund|scheme|schemes|subsidy|mudra|pmegp|cgtmse|nabard|collateral|capital|finance|paisa kahan|paise kahan|funding kaise)\b/i;
const BIZ_RE = /\b(business|startup|idea|kitna (paisa|lagta|lagega|invest)|cost|kharcha|kharch|profit|margin|success rate|kama|kamai|break.?even|launch|city fit|fit hai|kaunsa business|konsa business|kya start|start kar|invest)\b/i;
const SELF_RE = /\b(aura|lucid|ideaveda|idea veda|copilot|co-pilot|mesh|this app|tumhara app)\b/i;

/* the highest number a cost range names: "₹30k–1.5L" must not be offered to a ₹1 lakh
   budget because its midpoint happens to fit */
function costCeil(idea) {
  const range = String(idea.costRange || "");
  const unit = (t) => /cr|crore/i.test(t) ? 1e7 : /l\.?$|lakh|lac/i.test(t) ? 1e5 : /k/i.test(t) ? 1e3 : 1;
  let best = 0;
  const re = /(\u20b9)?\s*(\d+(?:\.\d+)?)\s*(k|l|lakh|lakhs|lac|cr|crore)?/gi;
  let m;
  while ((m = re.exec(range))) {
    const n = Number(m[2]);
    if (!n) continue;
    const v = n * (m[3] ? unit(m[3]) : (n >= 1000 ? 1 : 1));
    if (v > best) best = v;
  }
  return best || Number(idea.cost) || 0;
}

function budgetOf(q) {
  const m = norm(q).match(/(\d+(?:\.\d+)?)\s*(k|hazar|hazaar|l|lac|lakh|lakhs|cr|crore)\b/);
  if (m) {
    const n = Number(m[1]);
    const u = m[2];
    if (/^(k|hazar|hazaar)$/.test(u)) return n * 1e3;
    if (/^(l|lac|lakh|lakhs)$/.test(u)) return n * 1e5;
    return n * 1e7;
  }
  if (/kam paisa|sasta|chhota budget|low budget|small budget/.test(norm(q))) return 2e5;
  return 0;
}

function line(idea, city) {
  const fit = city && idea.cityFit && idea.cityFit[city] ? " \u00b7 " + city + " fit " + idea.cityFit[city] + "%" : "";
  return "\u2022 " + idea.name + " \u2014 " + idea.costRange + " to start, " + idea.success + "% success" + fit;
}

function ideaAnswer(idea, q) {
  const city = cityIn(q);
  const out = [];
  out.push(idea.name + ": " + (idea.costRange || money(idea.cost)) + " to start, " + idea.success + "% success rate, " + (idea.launch || "launch time not recorded") + " launch, " + (idea.difficulty || "difficulty not recorded") + ".");
  if (city && idea.cityFit && idea.cityFit[city]) out.push("City fit: " + city + " " + idea.cityFit[city] + "%.");
  if (idea.price && idea.unitCost) {
    const per = idea.price - idea.unitCost;
    out.push("Unit economics: " + idea.unit + " at " + money(idea.price) + ", cost " + money(idea.unitCost) + " per unit \u2014 " + money(per) + " margin per unit" +
      (idea.fixed && per > 0
        ? "; fixed " + money(idea.fixed) + "/month needs about " + Math.ceil(idea.fixed / per / (/day|din/i.test(idea.unit) ? 30 : 1)) +
          " " + (/day|din/i.test(idea.unit) ? "orders a day" : "units a month") + " to break even."
        : "."));
  }
  out.push("Ask me for a city (e.g. \"" + idea.name.split(" /")[0] + " in Indore\") and I will give the city fit.");
  return out.join("\n");
}

function fundingAnswer(q) {
  const one = findScheme(q);
  if (one) {
    const bits = [one.name + " (" + one.type + "): " + one.amount + "."];
    if (one.rate) bits.push("Rate / benefit: " + one.rate + ".");
    if (one.detail) bits.push(one.detail);
    if (one.apply) bits.push("Apply: " + one.apply + (one.url ? " (" + one.url + ")" : "") + ".");
    return bits.join("\n");
  }
  const lines = SCHEMES.map(s => "\u2022 " + s.name + " \u2014 " + s.amount + (s.rate ? " (" + s.rate + ")" : ""));
  return "Government options that actually exist for a first business:\n" + lines.join("\n") +
    "\nStart at JanSamarth (jansamarth.in) \u2014 most of these route through it. Name one (Mudra, PMEGP, CGTMSE, Surya Ghar, Stand-Up India, NABARD, Startup India) and I will give its limit and how to apply.";
}

function budgetAnswer(q) {
  const cap = budgetOf(q);
  if (!cap) return null;
  const city = cityIn(q);
  const pool = IDEAS.filter(i => costCeil(i) <= cap);
  if (!pool.length) return "Nothing in the verified dataset starts under " + money(cap) + " \u2014 the cheapest model recorded is " + IDEAS.slice().sort((a, b) => a.cost - b.cost)[0].name + " at " + IDEAS.slice().sort((a, b) => a.cost - b.cost)[0].costRange + ".";
  const ranked = pool.slice().sort((a, b) => {
    const fa = city && a.cityFit && a.cityFit[city] ? a.cityFit[city] : a.success;
    const fb = city && b.cityFit && b.cityFit[city] ? b.cityFit[city] : b.success;
    return fb - fa;
  }).slice(0, 3);
  return "Under " + money(cap) + (city ? " in " + city : "") + ", these are the strongest three in the verified dataset:\n" +
    ranked.map(i => line(i, city)).join("\n") +
    "\nPick one and I will give its full cost split and unit economics.";
}

function cityAnswer(q) {
  const city = cityIn(q);
  if (!city) return null;
  const ranked = IDEAS.filter(i => i.cityFit && i.cityFit[city])
    .sort((a, b) => b.cityFit[city] - a.cityFit[city]).slice(0, 3);
  if (!ranked.length) return null;
  return "Best city fit in " + city + " (from the verified dataset):\n" +
    ranked.map(i => "\u2022 " + i.name + " \u2014 " + i.cityFit[city] + "% fit, " + i.costRange + ", " + i.success + "% success").join("\n");
}

/* Returns { text, kind, idea } or null. null means: this is not a dataset question, let
   the normal brain answer it. */
function answer(question) {
  const q = String(question || "").trim();
  if (!q || q.length > 400) return null;
  if (SELF_RE.test(q)) return null;

  const idea = findIdea(q);
  const wantsMoney = BUDGET_HINT.test(q);
  const funding = FUNDING_RE.test(q);
  const biz = BIZ_RE.test(q);

  if (funding && !idea) return { kind: "funding", text: fundingAnswer(q) };
  if (funding && idea && /loan|funding|scheme|subsidy|capital/i.test(q)) return { kind: "funding", text: fundingAnswer(q) };
  if (idea) return { kind: "idea", idea: idea.id, text: ideaAnswer(idea, q) };
  if (wantsMoney) {
    const b = budgetAnswer(q);
    if (b) return { kind: "budget", text: b };
  }
  if (biz && cityIn(q)) {
    const c = cityAnswer(q);
    if (c) return { kind: "city", text: c };
  }
  return null;
}

const BUDGET_HINT = /\b(under|ke andar|budget|kitna paisa|kitne me|kitne mein|invest)\b|[\u20b9]?\s*\d+\s*(k|l|lakh|lakhs|cr|crore)\b/i;

module.exports = {
  answer,
  findIdea: (q) => findIdea(q),
  findScheme: (q) => findScheme(q),
  ideas: () => IDEAS,
  schemes: () => SCHEMES,
  money,
  costCeil,
  cityIn
};
