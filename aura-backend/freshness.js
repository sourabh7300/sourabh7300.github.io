const { dbg } = require("./debug");
/* ============================================================
   FRESHNESS RETRIEVAL — "latest Python" was answered 3.14.3 and "latest Node LTS" 24.x
   while the live web already said 3.15.2 and Node 26. The search ran; its result never
   became evidence, because (a) the prep budget threw the slow search away, (b) the index
   returned undated SEO pages with last year's version, and (c) nothing stopped the model
   from calling an old value "the newest".

   This module decides, without a model or a network call:
     - which asks really move (so they always pay for a search)
     - whether a result set actually carries the slot asked for (a version, a named CEO)
     - which result is newest (dated first, official domain first for version asks)
     - whether an answer may say "latest/newest" at all, and whether it is behind.
   ============================================================ */

/* a value that can have changed since training */
const ASK = /\b(latest|newest|current(ly)?|now|today|tonight|aaj|abhi|version|release[sd]?|release date|update[sd]?|lts|download|price[sd]?|rate[sd]?|score[sd]?|winner|won|launch(ed)?|ceo|chief executive|president|minister|coach|captain|chairman|population|gdp|ranking|standings|stock|ipo|crypto|weather)\b|20[2-9]\d/i;
const VERSION = /\b(version|release date|lts|download|stable)\b/i;
const IDENTITY = /\b(ceo|chief executive|president|prime minister|coach|captain|chairman|owner|head)\b/i;
const WHO = /\b(who('s| is)?|kaun|kaunsa|kis)\b/i;
const CLAIM = /\b(latest|newest|current(ly)?|abhi|aaj|naya|new)\b/i;
const PRERELEASE = /pre[- ]?releases?|alpha|beta|\brc\d?\b|release candidate|planned|in development|nightly|canary/i;

function isFresh(q) { return ASK.test(String(q || "")); }
function isVersionAsk(q) {
  const s = String(q || "");
  if (/\blts\b/i.test(s)) return true;
  return VERSION.test(s) && CLAIM.test(s);
}
function isIdentityAsk(q) {
  const s = String(q || "");
  return IDENTITY.test(s) && WHO.test(s);
}
/* does the answer put an unproven "latest/current" claim on the table? */
function claimsNewest(a) {
  const s = String(a || "");
  if (!s) return false;
  return (CLAIM.test(s) && /\b(version|release|lts|ceo|chief executive|president|model|price|available|line|series)\b/i.test(s)) ||
    /\bthe (newest|latest|current)\b/i.test(s);
}

/* official homes for the products people ask about most: the release page beats an SEO
   round-up that names last year's number */
const OFFICIAL = [
  [/\bpython\b/i, ["python.org"]],
  [/\bnode(\.?js)?\b/i, ["nodejs.org"]],
  [/\breact\b/i, ["react.dev"]],
  [/\bnext(\.?js)?\b/i, ["nextjs.org"]],
  [/\btypescript\b/i, ["typescriptlang.org"]],
  [/\bdjango\b/i, ["djangoproject.com"]],
  [/\bphp\b/i, ["php.net"]],
  [/\bchrome\b/i, ["chromereleases.googleblog.com"]],
  [/\bandroid\b/i, ["developer.android.com"]],
  [/\bubuntu\b/i, ["ubuntu.com"]],
];
function officialDomains(q) {
  const s = String(q || "");
  for (const [re, doms] of OFFICIAL) if (re.test(s)) return doms.slice();
  return [];
}
/* the page that states the release itself, not a page that discusses it: a search hit
   for "latest python" was the What's New in 3.13 article (its header mentions 3.15.2),
   and the model read 3.13 as the answer. One deterministic fetch removes the lottery. */
const OFFICIAL_PAGES = [
  [/\bpython\b/i, ["https://www.python.org/downloads/"]],
  [/\bnode(\.?js)?\b/i, ["https://nodejs.org/dist/index.json"]],
  [/\breact\b/i, ["https://react.dev/versions"]],
  [/\bnext(\.?js)?\b/i, ["https://nextjs.org/blog"]],
  [/\btypescript\b/i, ["https://www.typescriptlang.org/download"]],
  [/\bphp\b/i, ["https://www.php.net/downloads"]],
  [/\bubuntu\b/i, ["https://releases.ubuntu.com/"]],
  [/\bchrome\b/i, ["https://chromereleases.googleblog.com/"]],
  [/\bandroid\b/i, ["https://developer.android.com/tools/releases/platforms"]],
];
function officialPages(q) {
  const s = String(q || "");
  for (const [re, urls] of OFFICIAL_PAGES) if (re.test(s)) return urls.slice();
  return [];
}
/* the few lines around the newest stable number — what the model should copy */
/* the official snapshot, read the way that source states it: python.org says
   "Download Python 3.15.2"; Node publishes a JSON index where `lts` is the codename
   of the Active LTS line. Falling back to "highest version on the page" read the
   pre-release 3.16 and a JS-rendered page with no numbers at all. */
function officialVersion(url, body) {
  const u = String(url || ""), b = String(body || "");
  if (/python\.org/.test(u)) {
    const m = b.match(/Download Python\s+(\d{1,2}\.\d{1,2}\.\d{1,2})/);
    if (m) return { raw: m[1], excerpt: "Python.org lists Python " + m[1] + " for download as the latest stable release." };
  }
  if (/\.json(\?|$)/.test(u)) {
    /* a JSON source is read as JSON or not at all: falling back to "highest number in
       the raw body" read 15.6.75 out of npm metadata and called it the LTS release */
    try {
      const arr = JSON.parse(b);
      const lts = (Array.isArray(arr) ? arr : []).filter(x => x && x.lts).sort((x, y) => {
        const p = v => String(v.version || "").replace(/^v/, "").split(".").map(Number);
        const a = p(x), c = p(y);
        return (c[0] - a[0]) || (c[1] - a[1]) || (c[2] - a[2]);
      })[0];
      if (lts) {
        const ver = String(lts.version || "").replace(/^v/, "");
        return { raw: ver, excerpt: "Node.js " + ver + " ('" + lts.lts + "') is the Active LTS release, published " + (lts.date || "recently") + "." };
      }
    } catch (e) { dbg(e); }
    return null;
  }
  const text = b.replace(/<script\b[\s\S]*?<\/script[^>]*>/gi, " ").replace(/<style\b[\s\S]*?<\/style[^>]*>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const v = bestVersion(text);
  return v ? { raw: v.raw, excerpt: releaseExcerpt(text, v) } : null;
}
function releaseExcerpt(text, v) {
  const s = String(text || "").replace(/\s+/g, " ");
  if (!v) return s.slice(0, 240);
  const i = s.indexOf(v.raw);
  if (i < 0) return s.slice(0, 240);
  return s.slice(Math.max(0, i - 110), Math.min(s.length, i + 170)).trim();
}

/* the second and third query a freshness ask earns when the first set has no slot:
   release notes for a version, a plain news phrasing for a person */
function variants(q) {
  const s = String(q || "").replace(/\s+/g, " ").trim();
  /* the year is read from the clock at call time: a typed "2026" kept searching the
     old year after New Year (1 Jan 2027) */
  const year = String(new Date().getFullYear());
  const out = [s];
  if (isVersionAsk(s)) {
    out.push(s.replace(/\b(kya hai|kya|hai|abhi|aaj)\b/gi, " ").replace(/\s+/g, " ").trim() + " official release notes");
    out.push("newest stable " + s.replace(/\b(latest|newest|current(ly)?|kya hai|kya|hai|abhi|aaj)\b/gi, " ").replace(/\s+/g, " ").trim());
  } else if (isIdentityAsk(s)) {
    out.push(s.replace(/\b(who is|who's|who|kaun hai|kaun|current(ly)?|abhi|aaj)\b/gi, " ").replace(/\s+/g, " ").trim() + " " + year);
    out.push(s + " news");
  } else {
    out.push(s + " " + year);
  }
  const seen = new Set();
  return out.filter(x => x && x.length > 3 && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).slice(0, 3);
}

/* ---------- dates ---------- */
function hitDate(h) {
  const raw = h && (h.date || h.published || h.published_date);
  if (!raw) return 0;
  if (typeof raw === "number") return raw;
  const s = String(raw).slice(0, 200);
  if (/^\d{10,13}$/.test(s)) return Number(s.length === 10 ? s * 1000 : s);
  const t = Date.parse(s);
  if (!isNaN(t) && t > 0) return t;
  /* "3 days ago" — bounded counts so a long run of digits cannot backtrack */
  const ago = s.match(/(\d{1,7})[ \t]{0,8}(minute|hour|day|week|month)s?[ \t]{1,8}ago/i);
  if (ago) {
    const n = Number(ago[1]);
    const unit = { minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6 }[ago[2].toLowerCase()];
    return Date.now() - n * unit;
  }
  return 0;
}
function hitText(h) {
  return [h && h.title, h && h.snippet, h && h.extract].filter(Boolean).join(" ");
}
/* placeholder pages literally say "as of [current date]" and carry no year: not evidence
   of today, however fresh the crawl looks */
function placeholder(h) {
  return /\bas of\s*\[?current date\]?|\bupdated\s*\[?today\]?/i.test(hitText(h));
}

/* ---------- versions ---------- */
function versionList(text) {
  const out = [];
  const s = String(text || "");
  const re = /\b(\d{1,3})\.(\d{1,3})(?:\.(\d{1,3}))?\b/g;
  let m;
  while ((m = re.exec(s))) {
    const maj = Number(m[1]), min = Number(m[2]), pat = m[3] === undefined ? -1 : Number(m[3]);
    if (maj > 40 || min > 40) continue; /* years, IPs, ratios are not releases */
    /* "3.16 pre-release" marks the number it follows, not the stable 3.15.2 that a
       later sentence names — look mostly forward, not 90 chars in both directions */
    const after = s.slice(m.index, Math.min(s.length, m.index + m[0].length + 45));
    const before = s.slice(Math.max(0, m.index - 25), m.index);
    out.push({ maj, min, pat, raw: m[0], pre: PRERELEASE.test(after + " " + before) });
  }
  return out;
}
function higher(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a.maj !== b.maj) return a.maj > b.maj ? a : b;
  if (a.min !== b.min) return a.min > b.min ? a : b;
  return (a.pat || 0) >= (b.pat || 0) ? a : b;
}
/* the newest STABLE release any of these texts name */
function bestVersion() {
  let best = null;
  for (let i = 0; i < arguments.length; i++) {
    for (const v of versionList(arguments[i])) if (!v.pre) best = higher(best, v);
  }
  return best;
}

/* ---------- does the evidence carry the slot the question asked? ---------- */
/* A page that names a version is not automatically a source for TODAY's version: an
   undated SEO stub saying "the latest Python is 3.11" counted as grounding, so the
   variant search never ran and the model answered 3.14.3 from memory. A version line
   counts only from an official domain or from a page dated inside the last 400 days. */
function freshEnough(chunk) {
  const d = hitDate(chunk);
  if (d && Date.now() - d < 400 * 864e5) return true;
  const s = String((chunk && (chunk.url || chunk.title || chunk.snippet)) || chunk || "");
  const doms = officialDomains(s);
  return doms.some(dm => s.toLowerCase().includes(dm)) || /official|release notes|downloads?\b/i.test(s);
}
function versionSlotAsk(ask, chunk) {
  const text = (chunk && typeof chunk === "object" && !Array.isArray(chunk))
    ? hitText(chunk)
    : (Array.isArray(chunk) ? chunk.map(hitText).join("\n") : String(chunk || ""));
  const has = !!bestVersion(text);
  if (!has && !(/\blts\b/i.test(String(ask || "")) && ltsMajor(text) > 0)) return false;
  const labelled = /\b(latest|newest|current|stable|active lts|maintenance lts|download|released?)\b/i.test(text);
  return labelled && freshEnough(chunk);
}
/* ONE CLAUSE, ONE ROLE, ONE NAME. The first version accepted a role anywhere in a
   sentence and named the first capitalised pair, which answered "Elon Musk is the CEO
   of OpenAI" from a headline about a petition naming Jensen Huang as Nvidia's CEO. */
const ROLE_RE = /\b(?:ceo|chief executive(?: officer)?|c\.e\.o\.?|president|prime minister|coach|captain|chairman)\b/i;
const NAME_RE = /\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}\b/;
const NOT_CURRENT = /\b(former|ex-|resigned|stepped down|removed as|no longer|petition|sues?|lawsuit|candidate)\b/i;
/* the name must sit NEXT to the role and start with a capital: reading with a
   case-insensitive name pattern produced "for IPO is the CEO of OpenAI" */
function esc(s) { return String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
/* "Recent Xbox" and "Reinstate Jensen Huang" are capitalised pairs, not people */
const NON_PERSON_WORD = /^(recent|latest|newest|current|today|top|best|breaking|update|updated|official|download|according|report|reports|analysis|market|markets|stock|shares|while|after|before|former|chief|executive|senior|global|world|news|video|live|source|sources|more|read|watch|subscribe|share|comment|comments|reinstate|petition|backs|says|said|named|appoints?|appointed|hires?|fires?|resigns?|joins?|leaves?)$/i;
const ORG_WORD = /\b(xbox|windows|microsoft|google|apple|openai|anthropic|nvidia|amazon|meta|tesla|intel|adobe|android|iphone|chatgpt|copilot|linkedin|youtube|instagram|facebook|twitter|samsung|sony|oracle|ibm)\b/i;
function looksLikePerson(n) {
  const parts = String(n || "").trim().split(/\s+/);
  if (parts.length < 2 || parts.length > 3) return false;
  if (parts.some(p => NON_PERSON_WORD.test(p))) return false;
  if (ORG_WORD.test(String(n))) return false;
  return parts.every(p => /^[A-Z][a-z'\u2019-]{1,}$/.test(p) || /^[A-Z]{2,}$/.test(p));
}
function pairIn(line, entity) {
  const s = String(line || "");
  if (!s.trim() || NOT_CURRENT.test(s)) return null;
  const rm = s.match(ROLE_RE);
  if (!rm) return null;
  const i = rm.index, len = rm[0].length;
  /* the company belongs NEXT TO the role: "Jensen Huang as Nvidia CEO" in an article
     that mentions OpenAI somewhere else must not pass as OpenAI's CEO */
  if (entity && !new RegExp(esc(entity), "i").test(s.slice(Math.max(0, i - 15), i + len + 15))) return null;
  const before = s.slice(Math.max(0, i - 60), i);
  const after = s.slice(i + len, i + len + 60).replace(/^\s*(?:of|for|is|the|at|,)+\s*/i, "");
  const bm = before.match(NAME_RE), am = after.match(NAME_RE);
  const name = (bm && bm[0]) || (am && am[0]);
  if (!name || !looksLikePerson(name)) return null;
  return { name, role: rm[0] };
}
function personIn(line, entity) { return !!pairIn(line, entity); }
function supports(ask, hitsOrText) {
  if (Array.isArray(hitsOrText)) {
    const hits = hitsOrText.filter(h => h && !placeholder(h));
    if (!hits.length) return false;
    if (isVersionAsk(ask)) return hits.some(h => versionSlotAsk(ask, h));
    if (isIdentityAsk(ask)) {
      const ent = entityOf(ask);
      return hits.some(h => personIn(hitText(h), ent || undefined));
    }
    return hits.some(h => /20(2[5-9]|3\d)/.test(hitText(h)) || freshEnough(h));
  }
  const text = String(hitsOrText || "").replace(/CURRENT DATE & TIME[^\n]*/g, " "); /* a date line is not evidence */
  if (!text.trim()) return false;
  if (isVersionAsk(ask)) {
    /* the built evidence block keeps one chunk per [SOURCE n: … url] header */
    const chunks = text.split(/\[SOURCE \d+:/).slice(1);
    if (!chunks.length) return versionSlotAsk(ask, text);
    return chunks.some(c => !placeholder({ snippet: c }) && versionSlotAsk(ask, c));
  }
  if (isIdentityAsk(ask)) {
    const ent = entityOf(ask);
    return text.split(/[.\n]/).some(line => personIn(line, ent || undefined));
  }
  return /20(2[5-9]|3\d)/.test(text);
}

/* ---------- ranking ---------- */
function rank(ask, hits) {
  const list = (Array.isArray(hits) ? hits : []).filter(Boolean);
  const doms = officialDomains(ask);
  const score = (h) => {
    let s = 0;
    const url = String(h.url || "");
    if (doms.length && doms.some(d => url.includes(d))) s += 100;
    if (placeholder(h)) s -= 60;
    const t = hitText(h);
    if (/\b(latest|newest|current|stable|active lts|released?)\b/i.test(t)) s += 10;
    const d = hitDate(h);
    if (d) {
      const days = (Date.now() - d) / 864e5;
      if (days < 45) s += 20;
      else if (days < 200) s += 10;
      else if (days > 700) s -= 20;
    }
    return s;
  };
  return list.map((h, i) => ({ h, i, s: score(h) }))
    .sort((a, b) => (b.s - a.s) || (a.i - b.i))
    .map(x => x.h);
}

/* "Node.js 26 is the Active LTS line" names a release line with no dotted version,
   and "LTS version is 24.22.0" puts the role between product and number. Read the
   major of every LTS sentence separately so the two are comparable. */
function ltsMajor(text) {
  const parts = String(text || "").split(/\n|(?<!\d)\.\s+/);
  let best = 0;
  for (const p of parts) {
    if (!/\blts\b/i.test(p)) continue;
    /* "v26" has no word boundary before the digits, so anchor on "not a digit" */
    const m = p.match(/(?<!\d)(\d{2})(?:\.\d{1,2}){0,2}(?!\d)/);
    if (m) best = Math.max(best, Number(m[1]));
  }
  return best;
}

/* ---------- did the answer fall behind what the evidence shows? ---------- */
function staleClaim(ask, answer, evidence) {
  const a = String(answer || "");
  if (!a || !isFresh(ask) || !claimsNewest(a)) return false;
  const av = bestVersion(a);
  const ev = bestVersion(evidence);
  if (!av) return false;
  if (!ev) {
    /* an LTS line named by major only ("Node.js 26") is still comparable */
    if (!/\blts\b/i.test(String(ask || ""))) return false;
    const am = versionList(a);
    const em = ltsMajor(evidence);
    return !!(am.length && em && em > am[0].maj);
  }
  if (av.maj !== ev.maj) return ev.maj > av.maj; /* Node 24 answered, evidence says 26 */
  if (ev.min > av.min) return true;
  if (ev.min < av.min) return false;
  if (ev.pat >= 0 && av.pat >= 0) return ev.pat > av.pat;
  return false;
}

/* ---------- deterministic answers for a slot the official source just filled ----------
   Even with 3.15.2 as the first source, the lighter models answered 3.13 or 26.13 from
   somewhere else in the evidence. A version or a holder that the official page states
   exactly does not need a model to re-word it: the answer is that line, in the user's
   script, with the source named. */
const PRODUCTS = [
  [/\bpython\b/i, "Python"],
  [/\bnode(\.?js)?\b/i, "Node.js"],
  [/\breact\b/i, "React"],
  [/\bnext(\.?js)?\b/i, "Next.js"],
  [/\btypescript\b/i, "TypeScript"],
  [/\bphp\b/i, "PHP"],
  [/\bubuntu\b/i, "Ubuntu"],
  [/\bchrome\b/i, "Chrome"],
  [/\bandroid\b/i, "Android"],
];
function productName(ask) {
  const s = String(ask || "");
  for (const [re, name] of PRODUCTS) if (re.test(s)) return name;
  return "";
}
function quickVersion(ask, hits) {
  if (!isVersionAsk(ask) || !Array.isArray(hits)) return null;
  const h = hits.find(x => x && /official/i.test(String(x.title || "")) && bestVersion(hitText(x)));
  if (!h) return null;
  const v = bestVersion(hitText(h));
  if (!v) return null;
  return {
    value: v.raw,
    product: productName(ask) || "it",
    lts: /\blts\b/i.test(String(ask || "")) || /lts/i.test(hitText(h)),
    source: String(h.title || "").replace(/^Official release page\s*—\s*/i, "").slice(0, 90),
    url: String(h.url || ""),
  };
}
function entityOf(ask) {
  const m = String(ask || "").match(/(?:of|for|at|ka)\s+([A-Z][\w.&-]*(?:\s+[A-Z][\w.&-]*)*)/);
  return m ? m[1].trim() : "";
}
function roleOf(ask) {
  const m = String(ask || "").match(/\b(ceo|chief executive|c\.e\.o|president|prime minister|coach|captain|chairman)\b/i);
  return m ? m[1] : "";
}
function quickPerson(ask, hits) {
  if (!isIdentityAsk(ask) || !Array.isArray(hits)) return null;
  const entity = entityOf(ask);
  const role = roleOf(ask);
  for (const h of hits) {
    if (!h || placeholder(h)) continue;
    const text = hitText(h);
    if (entity && !new RegExp(entity.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(text)) continue;
    for (const line of text.split(/[.\n]/)) {
      for (const part of line.split(/[,;()]/)) {
        const pair = pairIn(part, entity || undefined);
        if (!pair) continue;
        return { name: pair.name, role: role || pair.role, entity: entity || "the company", source: String(h.title || "").slice(0, 90), url: String(h.url || "") };
      }
      const whole = pairIn(line, entity || undefined);
      if (whole) return { name: whole.name, role: role || whole.role, entity: entity || "the company", source: String(h.title || "").slice(0, 90), url: String(h.url || "") };
    }
  }
  return null;
}

/* ---------- Phase 5: one source line for every live answer ----------
   A live figure without its source, date and check time is still a guess to the reader.
   This helper builds that row from the same hits/evidence the answer saw. It never
   invents a date: an undated hit says "date not stated". */
function hostOf(url) {
  const m = String(url || "").match(/^https?:\/\/([^\/?#\s]+)/i);
  return m ? m[1].replace(/^www\./i, "").toLowerCase() : "";
}
/* only a real web link may become a clickable source row */
function safeUrl(raw) {
  const u = String(raw || "").trim();
  return /^https?:\/\/[^\s]+$/i.test(u) && u.length <= 600 ? u : "";
}
function ymd(raw) {
  const m = String(raw || "").match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  return m ? m[1] + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0") : "";
}
function isoDay(raw) {
  if (raw === undefined || raw === null || raw === "") return "";
  const y = ymd(raw);
  if (y) return y;
  let t = hitDate({ date: raw });
  if (t && t < 1e12) t *= 1000;
  if (!t) return "";
  const d = new Date(t);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}
/* strip trailing sentence punctuation with a loop, not a regex */
function rstripPunct(s) {
  const str = String(s || "");
  let e = str.length;
  while (e > 0 && ".,;".indexOf(str.charAt(e - 1)) >= 0) e--;
  return str.slice(0, e);
}
function sourceMeta(input, checkedAt) {
  try {
    let hit = null, evidence = "";
    if (Array.isArray(input)) hit = input.find(x => x && (x.url || x.title)) || null;
    else if (typeof input === "string") evidence = input;
    else if (input && typeof input === "object") {
      if (Array.isArray(input.hits)) hit = input.hits.find(x => x && (x.url || x.title)) || null;
      if (!hit && input.hit) hit = input.hit;
      evidence = String(input.evidence || "");
    }
    let url = hit ? safeUrl(hit.url) : "";
    if (!url && evidence) {
      const um = evidence.match(/https?:\/\/[^\s)\]}>,"']+/);
      if (um) url = safeUrl(rstripPunct(um[0]));
    }
    let source = hit ? String(hit.source || hit.site || "") : "";
    if (!source && url) source = hostOf(url) || "web source";
    if (!source && hit && hit.title) source = String(hit.title).replace(/^Official release page\s*[—–-]\s*/i, "");
    if (!source && evidence) {
      const sm = evidence.match(/\[SOURCE[ \t]{1,16}\d{1,6}:[ \t]{0,16}([^\]\r\n]{1,200})\]/i);
      if (sm) source = sm[1].replace(/^live web\s*[—–-]\s*/i, "").trim();
      const lm = evidence.match(/LIVE WEB RESULTS[^\n]{0,300}\n[ \t]{0,16}(?:\[\d{1,4}\][ \t]{0,8})?([^\n]{3,80})/i);
      if (!source && lm) source = lm[1].replace(/[ \t]{1,16}[—–-][ \t]{1,16}[^\n]{0,200}$/, "").trim();
    }
    if (!source) return null;
    let date = hit ? isoDay(hit.date || hit.published || hit.published_date || "") : "";
    /* an undated hit must not borrow a date from unrelated page text */
    if (!date && !hit && evidence) date = ymd(evidence);
    const at = new Date(checkedAt === undefined || checkedAt === null ? Date.now() : checkedAt);
    if (isNaN(at.getTime())) return null;
    const cleanSource = String(source).replace(/\s+/g, " ").trim().slice(0, 90);
    if (!cleanSource) return null;
    const when = date || "date not stated";
    const checked = at.toISOString().slice(0, 16).replace("T", " ") + " UTC";
    return {
      source: cleanSource,
      url,
      date: when,
      checkedAt: at.toISOString(),
      checked,
      line: "Source: " + cleanSource + " · " + when + " · checked " + checked
    };
  } catch (e) { return null; }
}
function sourceLine(input, checkedAt) {
  const m = sourceMeta(input, checkedAt);
  return m ? m.line : "";
}

module.exports = {
  quickVersion, quickPerson, productName,
  isFresh, isVersionAsk, isIdentityAsk, claimsNewest,
  officialDomains, officialPages, officialVersion, releaseExcerpt, variants, rank, supports, staleClaim,
  bestVersion, versionList, ltsMajor, hitDate, placeholder, higher, looksLikePerson,
  sourceMeta, sourceLine,
  ASK, CLAIM,
};
