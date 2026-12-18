/* checks the social lane (social.js) offline: platform detection, query shaping, the
   YouTube Data API path, the keyless page/oEmbed path, Reddit's public JSON, the honesty
   note for platforms that serve no public counts, and that a normal question never pays
   for a social call. Every transport is faked here — no network. */
const S = require("./social");
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.log("FAIL " + name); } }

/* ---------- platform detection ---------- */
ok("link: youtube watch", S.platformOfUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ").id === "youtube");
ok("link: youtu.be short", S.platformOfUrl("https://youtu.be/dQw4w9WgXcQ").id === "youtube");
ok("link: shorts", S.platformOfUrl("https://www.youtube.com/shorts/dQw4w9WgXcQ").id === "youtube");
ok("link: reddit", S.platformOfUrl("https://www.reddit.com/r/india/comments/abc123/title/").id === "reddit");
ok("link: x", S.platformOfUrl("https://x.com/sourabh/status/1").id === "x");
ok("link: instagram", S.platformOfUrl("https://www.instagram.com/reel/Cabc/").id === "instagram");
ok("link: tiktok", S.platformOfUrl("https://www.tiktok.com/@a/video/1").id === "tiktok");
ok("link: facebook", S.platformOfUrl("https://fb.watch/abc/").id === "facebook");
ok("link: linkedin", S.platformOfUrl("https://www.linkedin.com/posts/abc").id === "linkedin");
ok("link: unknown host", S.platformOfUrl("https://example.com/x") === null);

ok("bare link found", S.linkOf("ye dekho youtube.com/watch?v=dQw4w9WgXcQ bhai") === "https://youtube.com/watch?v=dQw4w9WgXcQ");
ok("no link", S.linkOf("youtube pe kya chal raha hai") === "");

ok("ask: platform named", S.isSocialAsk("youtube pe AURA ka video dekha kya"));
ok("ask: hinglish platform", S.isSocialAsk("insta pe ye reel dekhi?"));
ok("ask: pasted link only", S.isSocialAsk("https://youtu.be/dQw4w9WgXcQ"));
ok("ask: this video", S.isSocialAsk("is video ki poori detail do"));
ok("not social: plain question", !S.isSocialAsk("explain photosynthesis in one line"));
ok("not social: code question", !S.isSocialAsk("react useEffect cleanup kaise kare"));
ok("platforms listed", S.platformsIn("youtube aur reddit dono pe search karo").join(",") === "youtube,reddit");
ok("pasted link platform comes first", S.platformsIn("reddit pe https://youtu.be/dQw4w9WgXcQ").join(",") === "youtube,reddit");

/* ---------- query shaping ---------- */
const q = S.queryFor("bhai youtube pe AURA holographic assistant ka demo video dikhao");
ok("query drops platform name", !/youtube/i.test(q));
ok("query keeps the subject", /AURA/i.test(q) && /demo/i.test(q));
ok("query drops chatter", !/bhai|dikhao/i.test(q));
ok("query drops a pasted link", !/http/.test(S.queryFor("ye https://youtu.be/dQw4w9WgXcQ kya hai")));

/* ---------- formatters ---------- */
ok("iso 1h2m3s", S.isoDuration("PT1H2M3S") === "1:02:03");
ok("iso 12m", S.isoDuration("PT12M") === "12:00");
ok("iso 45s", S.isoDuration("PT45S") === "0:45");
ok("iso junk", S.isoDuration("") === "" && S.isoDuration("nope") === "");
ok("seconds duration", S.secondsDuration(3723) === "1:02:03" && S.secondsDuration(59) === "0:59");
ok("seconds junk", S.secondsDuration("") === "" && S.secondsDuration(0) === "");
ok("views millions", S.viewsText(1234567) === "1.2M views");
ok("views thousands", S.viewsText(1500) === "1.5K views");
ok("views plain", S.viewsText(42) === "42 views");
ok("views zero is absent", S.viewsText(0) === "");
ok("youtube id: watch", S.youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ") === "dQw4w9WgXcQ");
ok("youtube id: short", S.youtubeId("https://youtu.be/dQw4w9WgXcQ") === "dQw4w9WgXcQ");
ok("youtube id: none", S.youtubeId("https://youtube.com/@channel") === "");

/* ---------- YouTube Data API path ---------- */
const apiCalls = [];
const apiDeps = {
  youtubeKey: "fake-key",
  json: async (u) => {
    apiCalls.push(u);
    if (/youtube\/v3\/search/.test(u)) return { items: [{ id: { videoId: "dQw4w9WgXcQ" } }, { id: { videoId: "aaaaaaaaaaa" } }] };
    if (/youtube\/v3\/videos/.test(u)) return {
      items: [{
        id: "dQw4w9WgXcQ",
        snippet: { title: "AURA demo", channelTitle: "Sourabh Singh", publishedAt: "2026-03-02T10:00:00Z", description: "Holographic assistant demo" },
        contentDetails: { duration: "PT1H2M3S" },
        statistics: { viewCount: "1234567" }
      }]
    };
    return null;
  }
};
(async () => {
  const apiHits = await S.youtubeApi("AURA demo", apiDeps);
  ok("api: one hit", apiHits && apiHits.length === 1);
  ok("api: title carries channel", /AURA demo — Sourabh Singh/.test(apiHits[0].title));
  ok("api: url is the watch page", apiHits[0].url === "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  ok("api: snippet has duration", /1:02:03/.test(apiHits[0].snippet));
  ok("api: snippet has views", /1\.2M views/.test(apiHits[0].snippet));
  ok("api: two calls (search + videos)", apiCalls.length === 2);
  ok("api: no key means no api call", (await S.youtubeApi("x", { json: async () => { throw new Error("should not call"); } })) === null);

  /* ---------- keyless page + oEmbed path ---------- */
  const pageHtml = '<meta property="og:title" content="AURA demo video">' +
    '<meta name="description" content="A holographic assistant demo, built by Sourabh.">' +
    '"lengthSeconds":"3723","viewCount":"1234567","publishDate":"2026-03-02","ownerChannelName":"Sourabh Singh"';
  const pageDeps = {
    json: async (u) => (/oembed/.test(u) ? { title: "AURA demo video", author_name: "Sourabh Singh", thumbnail_url: "https://i.ytimg.com/x.jpg" } : null),
    text: async () => pageHtml
  };
  const vd = await S.youtubeDetails("https://youtu.be/dQw4w9WgXcQ", pageDeps);
  ok("page: title", vd.title === "AURA demo video");
  ok("page: channel", vd.author === "Sourabh Singh");
  ok("page: duration from lengthSeconds", vd.duration === "1:02:03");
  ok("page: views from viewCount", vd.views === "1.2M views");
  ok("page: published date", /2 Mar 2026/.test(vd.published));
  ok("page: description", /holographic assistant demo/i.test(vd.description));
  ok("page: facts block lines", /Duration: 1:02:03/.test(S.formatDetails(vd)) && /Views: 1\.2M views/.test(S.formatDetails(vd)));
  ok("page: not a video id", (await S.youtubeDetails("https://youtube.com/@someone", pageDeps)) === null);

  /* the real page is 1.5MB and a NEIGHBOUR's viewCount appears before our own: reading
     the first "viewCount" in the document reported someone else's numbers (measured) */
  const trapHtml = '{"videoRenderer":{"videoId":"aaaaaaaaaaa"}},"viewCount":"999","x":{"videoDetails":{"videoId":"dQw4w9WgXcQ","title":"AURA demo video","lengthSeconds":"3723","viewCount":"1234567","author":"Sourabh Singh","shortDescription":"A holographic assistant demo, built by Sourabh."},"publishDate":"2026-03-02"}';
  const trap = await S.youtubeDetails("https://youtu.be/dQw4w9WgXcQ", { text: async () => trapHtml });
  ok("page: reads our own viewCount, not a neighbour's", trap.views === "1.2M views");
  ok("page: title from videoDetails", trap.title === "AURA demo video");
  ok("page: duration from videoDetails", trap.duration === "1:02:03");
  ok("page: author from videoDetails", trap.author === "Sourabh Singh");

  /* ---------- Reddit public JSON ---------- */
  const redditJson = {
    data: {
      children: [{
        data: {
          title: "AURA is a holographic assistant", subreddit: "india", score: 812, num_comments: 96,
          created_utc: 1772445600, permalink: "/r/india/comments/abc123/aura/", selftext: "Built this over the weekend."
        }
      }]
    }
  };
  const rHits = await S.redditSearch("AURA holographic assistant", { json: async () => redditJson });
  ok("reddit: one hit", rHits && rHits.length === 1);
  ok("reddit: title carries subreddit", /r\/india/.test(rHits[0].title));
  ok("reddit: snippet has score and comments", /812 upvotes/.test(rHits[0].snippet) && /96 comments/.test(rHits[0].snippet));
  ok("reddit: absolute permalink", rHits[0].url === "https://www.reddit.com/r/india/comments/abc123/aura/");

  const threadJson = [
    { data: { children: [{ data: { title: "AURA post", author: "sourabh", subreddit: "india", score: 812, num_comments: 96, created_utc: 1772445600, permalink: "/r/india/comments/abc123/aura/", selftext: "Built this over the weekend." } }] } },
    { data: { children: [{ data: { body: "This looks great" } }, { data: { body: "How did you build it?" } }] } }
  ];
  const rd = await S.redditDetails("https://www.reddit.com/r/india/comments/abc123/aura/", { json: async () => threadJson });
  ok("reddit details: title", rd.title === "AURA post");
  ok("reddit details: author", rd.author === "u/sourabh");
  ok("reddit details: score", rd.score === 812 && rd.comments === 96);
  ok("reddit details: top comments", rd.topComments.length === 2 && /looks great/i.test(rd.topComments[0]));
  const rUrl = await new Promise(async (resolve) => {
    await S.redditDetails("https://www.reddit.com/r/india/comments/abc123/aura/", { json: async (u) => { resolve(u); return threadJson; } });
  });
  ok("reddit details: reads the .json twin", /comments\/abc123\/aura\.json\?limit=6/.test(rUrl));
  ok("reddit details: a non-thread url is null", (await S.redditDetails("https://www.reddit.com/r/india", { json: async () => threadJson })) === null);

  /* ---------- the lane ---------- */
  const searchCalls = [];
  const laneDeps = {
    search: async (s, n, fresh, extra) => {
      searchCalls.push({ s, extra });
      if (extra && extra.include_domains && extra.include_domains[0] === "youtube.com") {
        return [{ title: "AURA demo — YouTube", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", snippet: "demo" }];
      }
      return [{ title: "AURA on Instagram: reel", url: "https://www.instagram.com/reel/Cabc/", snippet: "AURA reel" }];
    },
    json: async (u) => (/oembed/.test(u) ? { title: "AURA demo", author_name: "Sourabh Singh" } : (/reddit/.test(u) ? { data: { children: [] } } : null)),
    text: async () => '"lengthSeconds":"3723","viewCount":"900"'
  };
  const lane = await S.search("bhai youtube pe AURA ka demo dikhao", laneDeps);
  ok("lane: platform detected", lane.platforms.join(",") === "youtube");
  ok("lane: hits returned", lane.hits.length >= 1);
  ok("lane: search restricted to youtube", searchCalls[0] && searchCalls[0].extra.include_domains[0] === "youtube.com");
  ok("lane: top hit enriched with numbers", /900 views/.test(lane.facts) && /1:02:03/.test(lane.facts));
  ok("lane: query is not the whole sentence", /AURA/.test(searchCalls[0].s) && !/bhai/i.test(searchCalls[0].s));

  const linkLane = await S.search("https://youtu.be/dQw4w9WgXcQ iski detail do", laneDeps);
  ok("lane: pasted link read directly", linkLane.details && linkLane.details.id === "dQw4w9WgXcQ");
  ok("lane: details become a hit", /Details — YouTube/.test(linkLane.hits[0].title));
  ok("lane: details hit carries the numbers", /1:02:03/.test(linkLane.hits[0].snippet));

  const insta = await S.search("instagram pe AURA", laneDeps);
  ok("lane: instagram restricted search", insta.hits.some(h => /instagram\.com/.test(h.url)));
  ok("lane: no invented count for instagram", !/views/i.test(insta.hits[0].snippet));

  let quiet = 0;
  const silentDeps = { search: async () => { quiet++; return []; }, json: async () => { quiet++; return null; }, text: async () => { quiet++; return ""; } };
  const none = await S.search("explain photosynthesis", silentDeps);
  ok("lane: a normal question stays free", none.hits.length === 0 && none.platforms.length === 0 && quiet === 0);

  /* ---------- honesty note ---------- */
  const note = S.formatDetails({ platform: "instagram", url: "https://www.instagram.com/reel/Cabc/", title: "AURA reel" });
  ok("note: instagram says counts are not public", /does not serve public view\/like counts/.test(note));

  const igDet = await S.details("https://www.instagram.com/reel/Cabc/", laneDeps);
  ok("details: instagram falls back to headline", igDet && /AURA/.test(igDet.title) && /headline and summary only/.test(igDet.note));
  ok("details: unknown host returns null", (await S.details("https://example.com/x", laneDeps)) === null);

  /* ---------- social radar (headlines for the Workbench Social tab) ---------- */
  const R = require("./social-radar");
  const rss = '<rss><channel><item><title>AURA &amp; open source AI tools - Example News</title><link>https://news.example.com/a</link><pubDate>Fri, 18 Dec 2026 10:00:00 GMT</pubDate><source url="https://example.com">Example News</source><description>&lt;p&gt;A short summary.&lt;/p&gt;</description></item><item><title>Second story - Other</title><link>https://news.example.com/b</link><pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>';
  const rssItems = R.parseRss(rss, "ai");
  ok("radar rss: two items", rssItems.length === 2);
  ok("radar rss: entities decoded and source suffix removed", rssItems[0].title === "AURA & open source AI tools" && rssItems[0].source === "Example News", rssItems[0]);
  ok("radar rss: date and link kept", rssItems[0].url === "https://news.example.com/a" && /2026-12-18/.test(rssItems[0].date));
  ok("radar rss: description cleaned", rssItems[0].snippet === "A short summary.", rssItems[0].snippet);
  const hnItems = R.parseHn({ hits: [{ title: "Show HN: AURA", url: "https://example.com/aura", objectID: "1", created_at: "2026-12-18T09:00:00Z", points: 42, num_comments: 7 }] }, "opensource");
  ok("radar hn: item has source, points and comments", hnItems.length === 1 && hnItems[0].source === "Hacker News" && /42 points/.test(hnItems[0].snippet) && /7 comments/.test(hnItems[0].snippet), hnItems[0]);
  ok("radar topics: five named topics", R.listTopics().length === 5 && R.topicById("partners").label === "Partner radar");
  ok("radar unknown topic is refused", (await R.radar("nope", { fetch: async () => { throw new Error("no"); } })).ok === false);
  const fakeFetch = async (u) => ({
    ok: true,
    text: async () => /news\.google\.com/.test(u) ? rss : JSON.stringify({ hits: [{ title: "HN story", url: "https://hn.example/1", objectID: "9", created_at: "2026-12-18T08:00:00Z", points: 5, num_comments: 1 }] })
  });
  R.clearCache();
  const liveRadar = await R.radar("ai", { fetch: fakeFetch, force: true });
  ok("radar: merges Google News + Hacker News", liveRadar.ok === true && liveRadar.items.length === 3 && liveRadar.items.some(i => i.source === "Hacker News") && liveRadar.items.some(i => i.source === "Example News"), liveRadar);
  ok("radar: newest first", /2026-12-18/.test(liveRadar.items[0].date));
  const cachedRadar = await R.radar("ai", { fetch: async () => { throw new Error("should use cache"); } });
  ok("radar: second call reads the cache", cachedRadar.ok === true && cachedRadar.cached === true && cachedRadar.items.length === 3);
  R.clearCache();
  const failedRadar = await R.radar("edtech", { fetch: async () => ({ ok: false, status: 503, text: async () => "" }), force: true });
  ok("radar: a failed feed returns an honest error, not fake news", failedRadar.ok === false && failedRadar.items.length === 0 && /unavailable/i.test(failedRadar.error));
  const fs = require("fs"), path = require("path");
  const serverSrc = fs.readFileSync(path.join(__dirname, "server.js"), "utf8");
  ok("radar: server route exists and is public", /app\.get\("\/v1\/social\/radar"/.test(serverSrc) && /req\.path === "\/v1\/social\/radar"/.test(serverSrc));

  console.log("pass " + pass + " · fail " + fail);
  process.exit(fail ? 1 : 0);
})();
