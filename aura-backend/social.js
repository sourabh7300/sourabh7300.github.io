const { dbg } = require("./debug");
/* ============================================================
   SOCIAL LANE (6 Dec 2026) — owner ask: "aura ko youtube ka gyan, social media ke saare
   platform search kar sake aur details le sake".

   What this does, without inventing a number anywhere:
     - recognises which platform a question is about (YouTube, Reddit, X, Instagram,
       TikTok, Facebook, LinkedIn, Threads) plus any pasted link on those hosts
     - searches INSIDE that platform first (YouTube Data API v3 when a key is set,
       otherwise a domain-restricted web search; Reddit's own public JSON for posts)
     - reads the DETAILS of a link: title, channel/author, duration, views, publish
       date, description — from oEmbed and the public page, the same numbers the
       platform itself prints
     - returns hits in the pipeline's usual {title, url, date, snippet} shape, with the
       details written INTO the snippet, so the answer lane grounds on them without a
       second block to parse

   Honesty rules baked in: every field is optional and simply absent when the platform
   did not return it, nothing is estimated, and the disclaimers say when a platform
   (Instagram, Facebook, X) does not serve public counts to a server at all — the lane
   then reports the page's own headline/summary instead of a made-up view count.

   Everything is dependency-injected (deps.search / deps.text / deps.json) so the whole
   module is testable offline with fake transports.
   ============================================================ */

const UA = "Mozilla/5.0 (compatible; AURA/1.0; +https://sourabh7300.github.io/aura/)";

const PLATFORMS = [
  {
    id: "youtube", label: "YouTube",
    hosts: ["youtube.com", "youtu.be", "m.youtube.com", "music.youtube.com"],
    ask: /\b(youtube|yt|shorts?|channel|subscribe|vlog|playlist|premiere)\b/i,
    searchDomains: ["youtube.com"]
  },
  {
    id: "reddit", label: "Reddit",
    hosts: ["reddit.com", "redd.it", "old.reddit.com"],
    ask: /\b(reddit|subreddit|r\/[a-z0-9_]+)\b/i,
    searchDomains: ["reddit.com"]
  },
  {
    id: "x", label: "X (Twitter)",
    hosts: ["x.com", "twitter.com", "mobile.twitter.com"],
    ask: /\b(twitter|x\.com|tweet|tweets|retweet|thread on x)\b/i,
    searchDomains: ["x.com", "twitter.com"]
  },
  {
    id: "instagram", label: "Instagram",
    hosts: ["instagram.com", "instagr.am"],
    ask: /\b(instagram|insta|reels?|igtv)\b/i,
    searchDomains: ["instagram.com"]
  },
  {
    id: "tiktok", label: "TikTok",
    hosts: ["tiktok.com", "vm.tiktok.com"],
    ask: /\b(tiktok|tik ?tok)\b/i,
    searchDomains: ["tiktok.com"]
  },
  {
    id: "facebook", label: "Facebook",
    hosts: ["facebook.com", "fb.com", "fb.watch", "m.facebook.com"],
    ask: /\b(facebook|\bfb\b)\b/i,
    searchDomains: ["facebook.com"]
  },
  {
    id: "linkedin", label: "LinkedIn",
    hosts: ["linkedin.com", "lnkd.in"],
    ask: /\blinkedin\b/i,
    searchDomains: ["linkedin.com"]
  },
  {
    id: "threads", label: "Threads",
    hosts: ["threads.net", "threads.com"],
    ask: /\bthreads\.net\b|\bthreads app\b/i,
    searchDomains: ["threads.net"]
  }
];

function byId(id) { return PLATFORMS.find(p => p.id === id) || null; }
function hostOf(url) {
  const m = String(url || "").match(/^https?:\/\/([^/?#]+)/i);
  return m ? m[1].toLowerCase().replace(/^www\./, "") : "";
}
function platformOfUrl(url) {
  const h = hostOf(url);
  if (!h) return null;
  for (const p of PLATFORMS) if (p.hosts.some(x => h === x || h.endsWith("." + x))) return p;
  return null;
}
/* strip trailing sentence punctuation with a loop, not a regex: a pasted run of dots
   or commas is user text and must not cost CPU in backtracking */
function rstripPunct(s) {
  const str = String(s || "");
  let e = str.length;
  while (e > 0 && ".,;:".indexOf(str.charAt(e - 1)) >= 0) e--;
  return str.slice(0, e);
}
/* a URL anywhere in the message — the ask may be nothing but a link */
function linkOf(text) {
  const m = String(text || "").match(/https?:\/\/[^\s<>"')]+/i);
  if (m) return rstripPunct(m[0]);
  /* "youtube.com/shorts/abc" without a scheme is still a link people paste */
  const bare = String(text || "").match(/\b((?:www\.)?(?:youtube\.com|youtu\.be|reddit\.com|x\.com|twitter\.com|instagram\.com|tiktok\.com|facebook\.com|linkedin\.com|threads\.net)\/[^\s<>"')]+)/i);
  return bare ? "https://" + rstripPunct(bare[1]) : "";
}
/* every platform the message names, in the order the table lists them (stable) */
function platformsIn(text) {
  const s = String(text || "");
  const out = [];
  for (const p of PLATFORMS) if (p.ask.test(s)) out.push(p.id);
  const l = linkOf(s);
  const lp = l ? platformOfUrl(l) : null;
  if (lp && out.indexOf(lp.id) < 0) out.unshift(lp.id);
  return out;
}
function isSocialAsk(text) {
  const s = String(text || "");
  if (platformsIn(s).length) return true;
  /* "is video ki poori detail do", "es post ka context batao" */
  return /\b(this|that|is|us|iss|ye|yeh)\s+(video|reel|post|tweet|thread|short|playlist|profile)\b/i.test(s);
}

/* The searchable core of the ask: Hinglish wrapper and platform names removed, because
   "youtube pe AURA kaise bana" must search "AURA kaise bana", not the whole sentence. */
function queryFor(text) {
  let q = String(text || "").replace(/https?:\/\/[^\s<>"')]+/gi, " ");
  q = q.replace(/\b(youtube|youtu\.be|reddit|twitter|x\.com|instagram|insta|tiktok|facebook|linkedin|threads|shorts?|reels?)\b/gi, " ");
  q = q.replace(/\b(mujhe|humein|please|plz|bhai|yaar|batao|bata|bataiye|batana|jankari|jaankari|chahiye|dijiye|de|do|kya|kaun|kaunsa|kaisi|kaise|hai|hain|ke|ki|ka|me|mein|par|pe|se|ka|liye|bare|baare|dekh|dekho|dekhe|dikhao|search|karo|kar|browse|details?|poori|puri|sab)\b/gi, " ");
  return q.replace(/[?!.]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
}

/* ---------- small formatters (each returns "" when the platform gave nothing) ---------- */
function isoDuration(raw) {
  const m = String(raw || "").match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return "";
  const d = Number(m[1] || 0), h = Number(m[2] || 0), mi = Number(m[3] || 0), s = Number(m[4] || 0);
  const totalH = h + d * 24;
  const pad = n => (n < 10 ? "0" + n : String(n));
  return totalH
    ? totalH + ":" + pad(mi) + ":" + pad(s)
    : mi + ":" + pad(s);
}
function secondsDuration(raw) {
  const n = Number(raw);
  if (!isFinite(n) || n <= 0) return "";
  const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = Math.floor(n % 60);
  const pad = x => (x < 10 ? "0" + x : String(x));
  return h ? h + ":" + pad(m) + ":" + pad(s) : m + ":" + pad(s);
}
function viewsText(raw) {
  const n = Number(String(raw || "").replace(/[^\d]/g, ""));
  if (!isFinite(n) || n <= 0) return "";
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, "") + "B views";
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M views";
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K views";
  return n + " views";
}
function dayText(raw) {
  const t = Date.parse(String(raw || ""));
  if (isNaN(t)) return String(raw || "").slice(0, 20);
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
/* oEmbed hands text back with entities (&mdash;, &amp;) — a title must not read like that */
function unent(s) {
  return String(s || "")
    .replace(/&mdash;/g, "—").replace(/&ndash;/g, "–")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(Number(d)))
    .replace(/&nbsp;/g, " ")
    /* &amp; is decoded LAST so "&amp;lt;" becomes the text "&lt;", not a tag */
    .replace(/&amp;/g, "&");
}
function oneLine(s, n) {
  return unent(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().slice(0, n || 300);
}

/* ---------- YouTube ---------- */
function youtubeId(url) {
  const s = String(url || "");
  const m = s.match(/(?:v=|\/shorts\/|\/embed\/|youtu\.be\/|\/live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : "";
}

/* The Data API is the only source that returns exact counts for a SEARCH. Without a key
   the lane still works: a domain-restricted web search finds the videos, and the public
   page/oEmbed fills the numbers for the top hits. */
async function youtubeApi(q, deps) {
  const key = deps.youtubeKey;
  if (!key || !deps.json) return null;
  try {
    const s = await deps.json("https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=6&q=" +
      encodeURIComponent(q) + "&key=" + encodeURIComponent(key));
    const ids = ((s && s.items) || []).map(x => x && x.id && x.id.videoId).filter(Boolean);
    if (!ids.length) return null;
    const v = await deps.json("https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=" +
      ids.join(",") + "&key=" + encodeURIComponent(key));
    const rows = (v && v.items) || [];
    if (!rows.length) return null;
    return rows.map(x => {
      const sn = x.snippet || {}, st = x.statistics || {}, cd = x.contentDetails || {};
      const bits = [isoDuration(cd.duration), viewsText(st.viewCount), sn.channelTitle, dayText(sn.publishedAt)].filter(Boolean);
      return {
        title: oneLine(sn.title, 140) + (sn.channelTitle ? " — " + oneLine(sn.channelTitle, 60) : ""),
        url: "https://www.youtube.com/watch?v=" + x.id,
        date: sn.publishedAt || "",
        snippet: bits.join(" · ") + (sn.description ? " — " + oneLine(sn.description, 260) : "")
      };
    });
  } catch (e) { return null; }
}

/* the public page and oEmbed: title, channel, duration, views, publish date, description */
async function youtubeDetails(url, deps) {
  const id = youtubeId(url);
  if (!id) return null;
  const out = { platform: "youtube", url: "https://www.youtube.com/watch?v=" + id, id };
  if (deps.json) {
    try {
      const o = await deps.json("https://www.youtube.com/oembed?format=json&url=" +
        encodeURIComponent("https://www.youtube.com/watch?v=" + id));
      if (o) { out.title = oneLine(o.title, 160); out.author = oneLine(o.author_name, 80); out.thumb = o.thumbnail_url || ""; }
    } catch (e) { dbg(e); }
  }
  if (deps.text) {
    try {
      /* MEASURED 6 Dec 2026: on a 1.55MB watch page the player fields sit around
         offset 910k, so a 400k slice found nothing — and reading the FIRST
         "viewCount" in the whole document returned a neighbour's number. The fix is to
         read the videoDetails object itself, wherever it starts. */
      const html = await deps.text("https://www.youtube.com/watch?v=" + id);
      if (html) {
        const at = html.indexOf('"videoDetails"');
        const chunk = at >= 0 ? html.slice(at, at + 8000) : html;
        const un = s => String(s || "").replace(/\\u0026/g, "&").replace(/\\n/g, " ").replace(/\\"/g, '"').replace(/\\\//g, "/");
        const len = (chunk.match(/"lengthSeconds":"(\d+)"/) || [])[1];
        const vc = (chunk.match(/"viewCount":"(\d+)"/) || [])[1];
        const pd = (html.match(/"publishDate":"([^"]+)"/) || [])[1] || (html.match(/"uploadDate":"([^"]+)"/) || [])[1];
        const ch = (chunk.match(/"author":"((?:[^"\\]|\\.)*)"/) || [])[1] ||
          (html.match(/"ownerChannelName":"([^"]+)"/) || [])[1];
        const metaDesc = (html.match(/<meta\s+name="description"\s+content="([^"]*)"/i) || [])[1];
        const metaTitle = (html.match(/<meta\s+property="og:title"\s+content="([^"]*)"/i) || [])[1];
        const t1 = (chunk.match(/"title":"((?:[^"\\]|\\.)*)"/) || [])[1];
        const d1 = (chunk.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/) || [])[1];
        if (len) out.duration = secondsDuration(len);
        if (vc) out.views = viewsText(vc);
        if (pd) out.published = dayText(pd);
        if (ch) out.author = out.author || oneLine(un(ch), 80);
        if (t1 || metaTitle) out.title = out.title || oneLine(un(t1 || metaTitle), 160);
        if (d1 || metaDesc) out.description = oneLine(un(d1 || metaDesc), 400);
      }
    } catch (e) { dbg(e); }
  }
  return (out.title || out.views || out.duration) ? out : null;
}

/* ---------- Reddit (public JSON; no account needed) ---------- */
function redditPostUrl(url) {
  const s0 = String(url || "");
  const dm = /^https?:\/\/(?:www\.)?reddit\.com/i.exec(s0);
  if (!dm) return "";
  let s = "https://www.reddit.com" + s0.slice(dm[0].length);
  const qa = s.indexOf("?"), ha = s.indexOf("#");
  const cut = qa < 0 ? ha : (ha < 0 ? qa : Math.min(qa, ha));
  if (cut >= 0) s = s.slice(0, cut);
  if (s.charAt(s.length - 1) === "/") s = s.slice(0, -1);
  return /\/comments\//i.test(s) ? s + ".json?limit=6&sort=top" : "";
}
async function redditSearch(q, deps) {
  if (!deps.json) return null;
  try {
    /* MEASURED 6 Dec 2026: Reddit answers a plain script with 403 from some hosts and
       not at all from others, so the JSON call is budgeted short and failing it is
       normal — the lane then reads Reddit through a domain-restricted web search. */
    const j = await deps.json("https://www.reddit.com/search.json?q=" + encodeURIComponent(q) +
      "&sort=relevance&t=year&limit=8", { headers: { "User-Agent": UA, Accept: "application/json" }, ms: 4000 });
    const kids = (j && j.data && j.data.children) || [];
    if (!kids.length) return null;
    return kids.map(k => k.data).filter(Boolean).map(d => {
      const bits = ["r/" + d.subreddit, Number(d.score) >= 0 ? d.score + " upvotes" : "", d.num_comments ? d.num_comments + " comments" : "", dayText((d.created_utc || 0) * 1000)].filter(Boolean);
      return {
        title: oneLine(d.title, 150) + " — " + bits[0],
        url: "https://www.reddit.com" + (d.permalink || ""),
        date: (d.created_utc || 0) * 1000,
        snippet: bits.join(" · ") + (d.selftext ? " — " + oneLine(d.selftext, 260) : (d.url && !/reddit\.com/.test(d.url) ? " — link: " + d.url : ""))
      };
    });
  } catch (e) { return null; }
}
async function redditDetails(url, deps) {
  const u = redditPostUrl(url);
  if (!u || !deps.json) return null;
  try {
    const j = await deps.json(u, { headers: { "User-Agent": UA, Accept: "application/json" }, ms: 4500 });
    const post = j && j[0] && j[0].data && j[0].data.children && j[0].data.children[0] && j[0].data.children[0].data;
    if (!post) return null;
    const comments = ((j[1] && j[1].data && j[1].data.children) || [])
      .map(c => c.data).filter(c => c && c.body).slice(0, 5)
      .map(c => oneLine(c.body, 220));
    return {
      platform: "reddit", url: "https://www.reddit.com" + (post.permalink || ""),
      title: oneLine(post.title, 200), author: "u/" + post.author, subreddit: "r/" + post.subreddit,
      score: post.score, comments: post.num_comments, published: dayText((post.created_utc || 0) * 1000),
      description: oneLine(post.selftext || post.url, 500),
      topComments: comments
    };
  } catch (e) { return null; }
}

/* ---------- the platforms that only answer through oEmbed ---------- */
async function oembedDetails(platform, url, deps) {
  if (!deps.json) return null;
  const ep = platform === "tiktok"
    ? "https://www.tiktok.com/oembed?url="
    : platform === "x" ? "https://publish.twitter.com/oembed?url="
      : platform === "instagram" ? "" : "";
  if (!ep) return null;
  try {
    /* publish.twitter.com 404s an x.com URL (measured 6 Dec 2026) but answers the same
       status on twitter.com, so the lookup address is normalised. */
    const lookup = platform === "x" ? url.replace(/^https?:\/\/(www\.)?x\.com/i, "https://twitter.com") : url;
    const o = await deps.json(ep + encodeURIComponent(lookup));
    if (!o) return null;
    return {
      platform,
      url,
      title: oneLine(o.title || o.author_name || "", 200) || undefined,
      author: oneLine(o.author_name || (o.author_url || "").split("/").pop() || "", 80) || undefined,
      description: o.html ? oneLine(o.html, 400) : undefined
    };
  } catch (e) { return null; }
}

/* The detail block the answer lane reads. Only lines the platform actually returned. */
function formatDetails(d) {
  if (!d) return "";
  const p = (byId(d.platform) || {}).label || d.platform;
  const lines = ["SOCIAL DETAILS — " + p + " (" + (d.url || "") + ")"];
  if (d.title) lines.push("Title: " + d.title);
  if (d.author) lines.push("Author/Channel: " + d.author);
  if (d.duration) lines.push("Duration: " + d.duration);
  if (d.views) lines.push("Views: " + d.views);
  if (d.published) lines.push("Published: " + d.published);
  if (d.score !== undefined) lines.push("Score: " + d.score + " upvotes, " + (d.comments || 0) + " comments");
  if (d.description) lines.push("Description: " + d.description);
  if (d.topComments && d.topComments.length) lines.push("Top comments: " + d.topComments.map(c => "- " + c).join(" "));
  if (!/^reddit|youtube|tiktok|x$/.test(d.platform) && !d.views) {
    lines.push("Note: " + p + " does not serve public view/like counts to a server, so only the page's own title and summary are reported here.");
  }
  return lines.join("\n");
}
function detailsToHits(d) {
  if (!d) return [];
  const facts = formatDetails(d);
  return [{
    title: "Details — " + ((byId(d.platform) || {}).label || d.platform) + ": " + oneLine(d.title || d.author || d.url, 120),
    url: d.url, date: d.published || "",
    snippet: facts.replace(/^SOCIAL DETAILS[^\n]*\n?/, "").replace(/\n/g, " · ").slice(0, 500)
  }];
}

async function details(url, deps) {
  const p = platformOfUrl(url);
  if (!p) return null;
  const real = String(url || "");
  let d = null;
  if (p.id === "youtube") d = await youtubeDetails(real, deps);
  else if (p.id === "reddit") d = await redditDetails(real, deps);
  else if (p.id === "tiktok" || p.id === "x") d = await oembedDetails(p.id, real, deps);
  if (d) return d;
  /* everyone else: the page's own headline + summary through one restricted search */
  if (deps.search) {
    try {
      const hits = await cap(deps.search(real, 3, false, { include_domains: p.searchDomains }), 5000, null);
      const top = (hits || [])[0];
      if (top) return {
        platform: p.id, url: real,
        title: oneLine(top.title, 200),
        description: oneLine(top.snippet || top.extract || "", 400),
        note: "headline and summary only"
      };
    } catch (e) { dbg(e); }
  }
  return null;
}

/* Every transport here is capped INSIDE the module: measured 6 Dec 2026, one configured
   search provider kept a social lane hanging past its own budget, so the caller's race
   threw away results that had already arrived. A cap per call means a slow lane loses
   only its own result. */
function cap(p, ms, fallback) {
  return Promise.race([
    Promise.resolve(p).catch(() => fallback),
    new Promise(r => setTimeout(() => r(fallback), ms))
  ]);
}

/* ---------- the lane the search path calls ---------- */
/* deps = { search(q, n, fresh, extra), text(url), json(url, opts), youtubeKey, limit } */
async function search(text, deps) {
  const d = deps || {};
  const ids = platformsIn(text).slice(0, 2);
  const link = linkOf(text);
  const q = queryFor(text) || queryFor(String(text || "").replace(link, "")) || "";
  const out = { platforms: ids, hits: [], details: null, facts: "" };
  if (!ids.length && !link) return out;

  /* A pasted link is a details question, not a search: read it directly. */
  if (link) {
    const det = await cap(details(link, d), 6000, null);
    if (det) {
      out.details = det;
      out.facts = formatDetails(det);
      out.hits.push.apply(out.hits, detailsToHits(det));
    }
  }

  const jobs = [];
  if (ids.indexOf("youtube") >= 0 && !(link && out.details && out.details.platform === "youtube")) {
    jobs.push((async () => {
      const api = await cap(youtubeApi(q || text, d), 5000, null);
      if (api && api.length) { out.hits.push.apply(out.hits, api); return; }
      if (!d.search) return;
      const hits = await cap(d.search(q || text, 6, false, { include_domains: ["youtube.com"] }), 5000, null);
      if (!hits || !hits.length) return;
      out.hits.push.apply(out.hits, hits.slice(0, 5));
      /* fill the numbers for the top video so the answer has duration/views, not just a title */
      const top = hits.slice(0, 2).map(h => h.url).filter(u => youtubeId(u));
      const dets = await Promise.all(top.map(u => cap(youtubeDetails(u, d), 6000, null)));
      const ok = dets.filter(Boolean);
      if (ok.length) {
        out.details = out.details || ok[0];
        out.facts = out.facts || ok.map(formatDetails).join("\n");
      }
    })());
  }
  if (ids.indexOf("reddit") >= 0 && !(link && out.details && out.details.platform === "reddit")) {
    jobs.push((async () => {
      const hits = await cap(redditSearch(q || text, d), 5000, null);
      if (hits && hits.length) out.hits.push.apply(out.hits, hits.slice(0, 5));
      else if (d.search) {
        const web = await cap(d.search(q || text, 5, false, { include_domains: ["reddit.com"] }), 5000, null);
        if (web && web.length) out.hits.push.apply(out.hits, web.slice(0, 5));
      }
    })());
  }
  for (const id of ids) {
    if (id === "youtube" || id === "reddit") continue;
    const p = byId(id);
    if (!p || !d.search) continue;
    jobs.push((async () => {
      const hits = await cap(d.search(q || text, 5, false, { include_domains: p.searchDomains }), 5000, null);
      if (hits && hits.length) out.hits.push.apply(out.hits, hits.slice(0, 4));
    })());
  }
  await Promise.all(jobs);

  /* de-duplicate by url, keep the first (platform-first) copy */
  const seen = new Set(), uniq = [];
  for (const h of out.hits) {
    const k = String((h && (h.url || h.title)) || "");
    if (!k || seen.has(k)) continue;
    seen.add(k);
    uniq.push(h);
  }
  out.hits = uniq;
  return out;
}

module.exports = {
  PLATFORMS, UA,
  linkOf, hostOf, platformOfUrl, platformsIn, isSocialAsk, queryFor,
  youtubeId, youtubeApi, youtubeDetails, redditSearch, redditDetails,
  details, formatDetails, detailsToHits, search,
  isoDuration, secondsDuration, viewsText, dayText
};
