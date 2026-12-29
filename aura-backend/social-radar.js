const { dbg } = require("./debug");
/* ============================================================
   SOCIAL RADAR (18 Dec 2026) — headlines and trend ideas for the
   Workbench Social tab. Public data only; no account, no key,
   no user text.

   Sources:
     - Google News RSS (India edition), one query per topic
     - Hacker News Algolia public API for the tech topics

   Every item keeps the source, link and date the feed returned.
   Nothing is invented: a failed feed returns fewer items or an
   honest error, never a made-up headline.
   ============================================================ */

const UA = "Mozilla/5.0 (compatible; AURA/1.0; +https://sourabh7300.github.io/aura/)";

const TOPICS = [
  { id: "ai", label: "AI & assistants", query: '("AI assistant" OR "open source AI" OR "AI tools") when:7d', hn: "AI assistant" },
  { id: "opensource", label: "Open source", query: '("open source" OR GitHub OR "MIT license") when:7d', hn: "open source" },
  { id: "edtech", label: "Edtech & students", query: '(edtech OR "online learning" OR "coding students" OR "study app") when:7d', hn: "edtech" },
  { id: "startups", label: "India startups", query: '("India startup" OR "Indian founders" OR "Jaipur startup" OR "India tech") when:7d', hn: "India startup" },
  { id: "partners", label: "Partner radar", query: '(Duolingo OR DeepL OR Postman OR Zoho OR Freshworks OR BrowserStack OR LambdaTest OR Udemy OR Quizlet OR Grammarly OR Replit) when:14d', hn: "" }
];

const CACHE_TTL = 10 * 60 * 1000;
const cache = new Map();

function topicById(id) {
  const key = String(id || "ai").toLowerCase();
  return TOPICS.find(t => t.id === key) || null;
}

function decodeEntities(s) {
  return String(s == null ? "" : s)
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]{1,6});/gi, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d{1,7});/g, (m, d) => String.fromCharCode(Number(d)))
    /* &amp; is decoded LAST so "&amp;lt;" stays text, not a tag */
    .replace(/&amp;/g, "&");
}

function cleanText(s) {
  /* decode first so escaped tags (&lt;p&gt;) are stripped too, then decode again */
  var x = decodeEntities(String(s == null ? "" : s));
  x = x.replace(/<[^>]*>/g, " ");
  return decodeEntities(x).replace(/\s+/g, " ").trim();
}

function isoDate(raw) {
  const t = Date.parse(String(raw || ""));
  return isNaN(t) ? "" : new Date(t).toISOString();
}

function dayText(iso) {
  const t = Date.parse(String(iso || ""));
  if (isNaN(t)) return "";
  return new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

/* Google News RSS: <item><title>Headline - Source</title><link>...</link>
   <pubDate>...</pubDate><source url="...">Source</source><description>...</description></item> */
function parseRss(xml, topicId) {
  const out = [];
  const text = String(xml || "");
  const re = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = re.exec(text))) {
    const block = m[1];
    const grab = (tag) => {
      const r = new RegExp("<" + tag + "\\b[^>]*>([\\s\\S]*?)<\\/" + tag + ">", "i").exec(block);
      return r ? r[1] : "";
    };
    let title = cleanText(grab("title"));
    const link = cleanText(grab("link"));
    const sourceRaw = cleanText(grab("source"));
    const iso = isoDate(cleanText(grab("pubDate")));
    const desc = cleanText(grab("description"));
    if (!title || !link) continue;
    let source = sourceRaw;
    if (!source) {
      const i = title.lastIndexOf(" - ");
      if (i > 12) { source = title.slice(i + 3).trim(); title = title.slice(0, i).trim(); }
    } else {
      const suffix = " - " + source;
      if (title.endsWith(suffix)) title = title.slice(0, -suffix.length).trim();
    }
    if (!title) continue;
    const snippet = desc && desc !== title ? desc.slice(0, 220) : "";
    out.push({ title: title.slice(0, 220), url: link, source: source || "Google News", date: iso, dateText: dayText(iso), snippet, topic: topicId });
  }
  return out;
}

/* Hacker News Algolia: hits[] with title, url, objectID, created_at, points, num_comments */
function parseHn(json, topicId) {
  const hits = (json && Array.isArray(json.hits)) ? json.hits : [];
  return hits.map(h => {
    const title = cleanText(h && h.title);
    if (!title) return null;
    const iso = isoDate(h.created_at);
    const meta = [];
    if (Number(h.points) >= 0) meta.push(Number(h.points) + " points");
    if (Number(h.num_comments) >= 0) meta.push(Number(h.num_comments) + " comments");
    return {
      title: title.slice(0, 220),
      url: String(h.url || ("https://news.ycombinator.com/item?id=" + (h.objectID || ""))),
      source: "Hacker News",
      date: iso,
      dateText: dayText(iso),
      snippet: meta.join(" · "),
      topic: topicId
    };
  }).filter(Boolean);
}

function googleUrl(topic) {
  return "https://news.google.com/rss/search?q=" + encodeURIComponent(topic.query) + "&hl=en-IN&gl=IN&ceid=IN:en";
}
function hnUrl(topic) {
  return "https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=12&query=" + encodeURIComponent(topic.hn);
}

async function getText(url, fetchImpl, ms) {
  if (typeof fetchImpl !== "function") throw new Error("no fetch");
  let timer = null;
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  if (ctrl) timer = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, ms || 7000);
  try {
    const res = await fetchImpl(url, {
      headers: { "User-Agent": UA, "Accept": "application/rss+xml, application/json, text/xml, */*" },
      redirect: "follow",
      signal: ctrl ? ctrl.signal : undefined
    });
    if (!res || !res.ok) throw new Error("HTTP " + (res ? res.status : "?"));
    return await res.text();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function dedupe(items) {
  const seen = new Set(), out = [];
  for (const it of items) {
    if (!it || !it.title) continue;
    const key = (it.url || "") + "|" + it.title.toLowerCase();
    const titleKey = it.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (seen.has(key) || (titleKey && seen.has(titleKey))) continue;
    seen.add(key);
    if (titleKey) seen.add(titleKey);
    out.push(it);
  }
  return out;
}

function sortByDate(items) {
  return items.slice().sort((a, b) => {
    const ta = Date.parse(a.date || "") || 0, tb = Date.parse(b.date || "") || 0;
    return tb - ta;
  });
}

/* deps = { fetch, force, now, ms }. fetch defaults to globalThis.fetch. */
async function radar(topicId, deps) {
  const d = deps || {};
  const topic = topicById(topicId);
  if (!topic) return { ok: false, topic: String(topicId || ""), items: [], error: "Unknown topic." };
  const now = typeof d.now === "number" ? d.now : Date.now();
  const cached = cache.get(topic.id);
  if (!d.force && cached && (now - cached.at) < CACHE_TTL) {
    return { ok: true, topic: topic.id, label: topic.label, items: cached.items, updatedAt: new Date(cached.at).toISOString(), cached: true };
  }
  const fetchImpl = d.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
  const base = { topic: topic.id, label: topic.label, updatedAt: new Date(now).toISOString() };
  const jobs = [getText(googleUrl(topic), fetchImpl, d.ms || 7000).then(x => parseRss(x, topic.id))];
  if (topic.hn) jobs.push(getText(hnUrl(topic), fetchImpl, d.ms || 7000).then(x => parseHn(JSON.parse(x), topic.id)));
  const settled = await Promise.allSettled(jobs);
  let items = [];
  for (const r of settled) {
    if (r.status === "fulfilled" && Array.isArray(r.value)) items = items.concat(r.value);
    else if (r.status === "rejected") dbg(r.reason);
  }
  items = sortByDate(dedupe(items)).slice(0, 24);
  if (items.length) {
    cache.set(topic.id, { at: now, items });
    return Object.assign({ ok: true, items, cached: false }, base);
  }
  if (cached && cached.items && cached.items.length) {
    return Object.assign({ ok: true, stale: true, items: cached.items, cached: true, updatedAt: new Date(cached.at).toISOString(), error: "Live feed is slow. Showing the last saved headlines." }, { topic: topic.id, label: topic.label });
  }
  return Object.assign({ ok: false, items: [], error: "Live feed is unavailable right now." }, base);
}

function listTopics() { return TOPICS.map(t => ({ id: t.id, label: t.label })); }
function clearCache() { cache.clear(); }

module.exports = {
  TOPICS, listTopics, topicById, parseRss, parseHn,
  googleUrl, hnUrl, radar, clearCache,
  cleanText, decodeEntities
};
