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

/* ============ STATIC REFERENCE TABLE (10 Dec 2026) ============
   Owner ask: "isko aur data do, sab cheez ka knowledge". These are fixed facts that do
   not change with time and were checked by hand: capitals, unit factors, month lengths.
   Nothing here is generated, and nothing here carries a date or a market number, so it
   cannot go stale. The Swiss "Bern" style answer is better than a model's guess, and it
   costs no tokens.

   Rule: this lane answers ONLY a direct question about one of these rows. Anything else
   returns null and the normal brain answers. */
const NAME_CAPITAL = [
  ["Andhra Pradesh", "Amaravati"], ["Arunachal Pradesh", "Itanagar"], ["Assam", "Dispur"],
  ["Bihar", "Patna"], ["Chhattisgarh", "Raipur"], ["Goa", "Panaji"],
  ["Gujarat", "Gandhinagar"], ["Haryana", "Chandigarh"], ["Himachal Pradesh", "Shimla"],
  ["Jharkhand", "Ranchi"], ["Karnataka", "Bengaluru"], ["Kerala", "Thiruvananthapuram"],
  ["Madhya Pradesh", "Bhopal"], ["Maharashtra", "Mumbai"], ["Manipur", "Imphal"],
  ["Meghalaya", "Shillong"], ["Mizoram", "Aizawl"], ["Nagaland", "Kohima"],
  ["Odisha", "Bhubaneswar"], ["Orissa", "Bhubaneswar"], ["Punjab", "Chandigarh"],
  ["Rajasthan", "Jaipur"], ["Sikkim", "Gangtok"], ["Tamil Nadu", "Chennai"],
  ["Telangana", "Hyderabad"], ["Tripura", "Agartala"], ["Uttar Pradesh", "Lucknow"],
  ["Uttarakhand", "Dehradun"], ["West Bengal", "Kolkata"],
  ["Delhi", "New Delhi"], ["Jammu and Kashmir", "Srinagar in summer and Jammu in winter"],
  ["Ladakh", "Leh"], ["Chandigarh", "Chandigarh"], ["Puducherry", "Puducherry"],
  ["Andaman and Nicobar Islands", "Port Blair"],
  ["Dadra and Nagar Haveli and Daman and Diu", "Daman"], ["Lakshadweep", "Kavaratti"],
  ["India", "New Delhi"], ["United States", "Washington, D.C."], ["USA", "Washington, D.C."],
  ["America", "Washington, D.C."], ["United Kingdom", "London"], ["UK", "London"],
  ["France", "Paris"], ["Germany", "Berlin"], ["Italy", "Rome"], ["Spain", "Madrid"],
  ["Portugal", "Lisbon"], ["Netherlands", "Amsterdam"], ["Belgium", "Brussels"],
  ["Switzerland", "Bern"], ["Austria", "Vienna"], ["Sweden", "Stockholm"],
  ["Norway", "Oslo"], ["Denmark", "Copenhagen"], ["Finland", "Helsinki"],
  ["Poland", "Warsaw"], ["Russia", "Moscow"], ["Ukraine", "Kyiv"], ["Turkey", "Ankara"],
  ["China", "Beijing"], ["Japan", "Tokyo"], ["South Korea", "Seoul"],
  ["North Korea", "Pyongyang"], ["Thailand", "Bangkok"], ["Vietnam", "Hanoi"],
  ["Indonesia", "Jakarta"], ["Malaysia", "Kuala Lumpur"], ["Singapore", "Singapore"],
  ["Philippines", "Manila"], ["Pakistan", "Islamabad"], ["Bangladesh", "Dhaka"],
  ["Sri Lanka", "Sri Jayawardenepura Kotte"], ["Nepal", "Kathmandu"], ["Bhutan", "Thimphu"],
  ["Myanmar", "Naypyidaw"], ["Afghanistan", "Kabul"], ["Iran", "Tehran"],
  ["Iraq", "Baghdad"], ["Saudi Arabia", "Riyadh"], ["United Arab Emirates", "Abu Dhabi"],
  ["UAE", "Abu Dhabi"], ["Qatar", "Doha"], ["Egypt", "Cairo"],
  ["South Africa", "Pretoria"], ["Kenya", "Nairobi"], ["Nigeria", "Abuja"],
  ["Ghana", "Accra"], ["Ethiopia", "Addis Ababa"], ["Brazil", "Brasilia"],
  ["Argentina", "Buenos Aires"], ["Chile", "Santiago"], ["Mexico", "Mexico City"],
  ["Canada", "Ottawa"], ["Australia", "Canberra"], ["New Zealand", "Wellington"]
];
const CAPITAL_RE = /\bcapital\b|\brajdhani\b/i;
/* the number in front of a unit must be a real number, so "in 2 minutes" never converts */
const CONV = [
  { from: ["km", "kilometre", "kilometer", "kilometres", "kilometers"], to: ["mi", "mile", "miles"], f: 0.621371, out: "miles" },
  { from: ["mi", "mile", "miles"], to: ["km", "kilometre", "kilometer", "kilometres", "kilometers"], f: 1.609344, out: "km" },
  { from: ["kg", "kilo", "kilos", "kilogram", "kilograms"], to: ["lb", "lbs", "pound", "pounds"], f: 2.204623, out: "pounds" },
  { from: ["lb", "lbs", "pound", "pounds"], to: ["kg", "kilo", "kilos", "kilogram", "kilograms"], f: 0.4535924, out: "kg" },
  { from: ["cm", "centimetre", "centimeter", "centimetres", "centimeters"], to: ["in", "inch", "inches"], f: 0.3937008, out: "inches" },
  { from: ["in", "inch", "inches"], to: ["cm", "centimetre", "centimeter", "centimetres"], f: 2.54, out: "cm" },
  { from: ["m", "metre", "meter", "metres", "meters"], to: ["ft", "foot", "feet"], f: 3.28084, out: "feet" },
  { from: ["ft", "foot", "feet"], to: ["m", "metre", "meter", "metres", "meters"], f: 0.3048, out: "metres" },
  { from: ["l", "litre", "liter", "litres", "liters"], to: ["gal", "gallon", "gallons"], f: 0.2641721, out: "US gallons" },
  { from: ["gal", "gallon", "gallons"], to: ["l", "litre", "liter", "litres", "liters"], f: 3.785412, out: "litres" }
];
const MONTH_DAYS = { january: 31, february: 28, march: 31, april: 30, may: 31, june: 30, july: 31, august: 31, september: 30, october: 31, november: 30, december: 31 };

function fmt(n, dp) {
  const v = Math.round(n * Math.pow(10, dp || 0)) / Math.pow(10, dp || 0);
  return String(v);
}

function capitalAnswer(q) {
  if (!CAPITAL_RE.test(q)) return null;
  const t = " " + norm(q) + " ";
  /* the longest name wins, so "Andhra Pradesh" is not read as "Pradesh" or "India" */
  let hit = null;
  for (const [name, cap] of NAME_CAPITAL) {
    if (!t.includes(" " + norm(name) + " ")) continue;
    if (!hit || name.length > hit[0].length) hit = [name, cap];
  }
  if (!hit) return null;
  return { kind: "reference", text: hit[1] + " is the capital of " + hit[0] + "." };
}

function countAnswer(q) {
  const t = norm(q);
  if (!/(how many|kitne|kitni|number of|total)\b/.test(t)) return null;
  if (/\bstates?\b|\brajya\b|\brajye\b/.test(t) && /\bindia\b|\bhindustan\b|\bbharat\b/.test(t)) {
    return { kind: "reference", text: "India has 28 states and 8 union territories. The union territories are Delhi, Jammu and Kashmir, Ladakh, Chandigarh, Puducherry, Andaman and Nicobar Islands, Dadra and Nagar Haveli and Daman and Diu, and Lakshadweep." };
  }
  if (/\bunion territories\b|\bkendrashasit\b/.test(t) && /\bindia\b|\bbharat\b/.test(t)) {
    return { kind: "reference", text: "India has 8 union territories: Delhi, Jammu and Kashmir, Ladakh, Chandigarh, Puducherry, Andaman and Nicobar Islands, Dadra and Nagar Haveli and Daman and Diu, and Lakshadweep." };
  }
  return null;
}

function convertAnswer(q) {
  const t = norm(q);
  if (/\bdays?\b|\bdin\b/.test(t)) {
    const month = Object.keys(MONTH_DAYS).find(m => t.includes(m));
    if (month) {
      const yr = (t.match(/\b(\d{4})\b/) || [])[1];
      const leap = yr ? ((Number(yr) % 4 === 0 && Number(yr) % 100 !== 0) || Number(yr) % 400 === 0) : false;
      const d = month === "february" && leap ? 29 : MONTH_DAYS[month];
      return { kind: "reference", text: month.charAt(0).toUpperCase() + month.slice(1) + " has " + d + " days" + (month === "february" && leap ? " in " + yr + " (leap year)." : ".") };
    }
  }
  /* temperature first: the factors below are linear, temperature is not */
  const tm = t.match(/(-?\d+(?:\.\d+)?)\s*(?:c|celsius|centigrade)\s*(?:to|in|me|kitne|equals?)?\s*(?:f|fahrenheit)\b/);
  if (tm) {
    const c = Number(tm[1]);
    return { kind: "reference", text: fmt(c) + " C is " + fmt(c * 9 / 5 + 32, 1) + " F." };
  }
  const tf = t.match(/(-?\d+(?:\.\d+)?)\s*(?:f|fahrenheit)\s*(?:to|in|me|kitne|equals?)?\s*(?:c|celsius|centigrade)\b/);
  if (tf) {
    const f = Number(tf[1]);
    return { kind: "reference", text: fmt(f) + " F is " + fmt((f - 32) * 5 / 9, 1) + " C." };
  }
  const num = t.match(/(-?\d+(?:\.\d+)?)\s*([a-z]+)\s*(?:to|in|me|kitne|into|equals?|barabar)\s*([a-z]+)/);
  if (!num) return null;
  const value = Number(num[1]), from = num[2], to = num[3];
  const row = CONV.find(c => c.from.includes(from) && c.to.includes(to));
  if (!row) return null;
  const out = value * row.f;
  return { kind: "reference", text: fmt(value) + " " + from + " is " + fmt(out, out < 10 ? 2 : 1) + " " + row.out + "." };
}

function referenceAnswer(q) {
  return capitalAnswer(q) || countAnswer(q) || convertAnswer(q);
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
  /* fixed facts first: "capital" is in the funding word list, so a capital question must
     be answered here before the scheme lookup ever sees it */
  const ref = referenceAnswer(q);
  if (ref) return ref;

  const idea = findIdea(q);
  const wantsMoney = BUDGET_HINT.test(q);
  const funding = FUNDING_RE.test(q);
  const biz = BIZ_RE.test(q);
  const scheme = funding ? findScheme(q) : null;
  /* ASKED ONLY WHEN ASKED (10 Dec 2026). Owner report: "koi bhi baat par IdeaVeda wala
     startup bina bole hello dene lagta hai … koi word pakad leta hai". One shared word
     was enough: "what is solar energy", "gym membership cost in delhi", "solar panel
     price" and "best coaching for upsc" all returned a business model instead of the
     answer they asked for. A dataset answer now needs business intent — a business noun,
     or a budget/cost question that is not about a thing you buy. */
  const intent = INTENT_RE.test(q);
  const consumer = CONSUMER_RE.test(q);
  const words = q.split(/\s+/).filter(Boolean).length;
  /* "cloud kitchen in Pune" is a straight fit question; "gym membership cost in delhi"
     is not, and the consumer word tells the two apart */
  const shortCityAsk = !!cityIn(q) && words <= 6 && !consumer;
  const wantsBiz = intent || (wantsMoney && !consumer) || shortCityAsk;
  const namedScheme = scheme && /mudra|pmegp|cgtmse|nabard|stand.?up|surya|pmfme|startup india|food processing/i.test(q);

  if (!wantsBiz && !namedScheme) return null;
  if (funding) return { kind: "funding", text: fundingAnswer(q) };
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

/* a business answer needs a business ask: the noun, or a cost/budget question */
const INTENT_RE = /\b(business|businesses|startup|start-up|dhandha|franchise|scheme|subsidy|funding|business idea|venture)\b|kitna (paisa|capital|investment|kharch)|paisa (lagta|lagega|lagna|lage)|kharcha|profit margin|success rate|break.?even|unit economics|cost to (start|open|run)|investment/i;
/* things people buy or study about: these words mean the question is not about starting
   a business, even when the same noun appears in the dataset */
const CONSUMER_RE = /\b(membership|price|bill|energy|panel|fee|fees|salary|warranty|specs?|review|recipe|homework|exam|syllabus|phone|iphone|laptop|car|bike|ticket|tickets|subscription|admission|course)\b/i;
const BUDGET_HINT = /\b(under|ke andar|budget|kitna paisa|kitne me|kitne mein|invest)\b|[\u20b9]?\s*\d+\s*(k|l|lakh|lakhs|cr|crore)\b/i;

module.exports = {
  answer,
  referenceAnswer,
  findIdea: (q) => findIdea(q),
  findScheme: (q) => findScheme(q),
  ideas: () => IDEAS,
  schemes: () => SCHEMES,
  money,
  costCeil,
  cityIn
};
