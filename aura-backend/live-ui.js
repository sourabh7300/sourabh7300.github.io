/* ================= AURA LIVE — the public showpiece =====================
   Served at /live with its own read-only feed at /api/live. This page is the
   public face of the Control Room: the same real signals (uptime, the
   maintenance crew, fixes shipped today, lane checks), but only the safe
   summary — no secrets, no key values, no env names, no session, no writes.

   One file, no external asset, no framework. Every byte the browser runs
   comes from this server under a fresh CSP nonce per request.
   ======================================================================= */
"use strict";

const crypto = require("crypto");

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function nonce() {
  return crypto.randomBytes(16).toString("base64");
}

function page(opts) {
  const o = opts || {};
  const n = esc(o.nonce || "");
  const build = esc(o.build || "");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>AURA Live — the AI workspace that runs itself</title>
<meta name="description" content="AURA is a free AI workspace for students and makers, built in public. See its real pulse: uptime, the maintenance crew that fixes it, fixes shipped today and every lane checked live.">
<meta name="theme-color" content="#05060c">
<meta property="og:title" content="AURA Live — the AI workspace that runs itself">
<meta property="og:description" content="Real uptime, a four-bot maintenance crew, fixes shipped today and live lane checks. Built in public, no secrets shown.">
<meta property="og:type" content="website">
<meta property="og:image" content="https://sourabh7300.github.io/aura/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="AURA Live — the AI workspace that runs itself">
<meta name="twitter:description" content="Real uptime, a four-bot maintenance crew and fixes shipped today. Built in public.">
<meta name="twitter:image" content="https://sourabh7300.github.io/aura/og-image.png">
<style nonce="${n}">
  :root{
    --bg:#05060c; --panel:rgba(13,20,36,.82); --panel2:rgba(8,12,23,.86); --line:rgba(120,170,255,.16);
    --ink:#eef4ff; --muted:#94a7c8; --cyan:#3fd0ff; --violet:#7b5cff; --mint:#63f0d6;
    --good:#37d399; --warn:#ffc857; --bad:#ff6b81;
    --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
    --sans:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
    --serif:Georgia,"Times New Roman",serif;
  }
  *{box-sizing:border-box;margin:0;padding:0}
  html{scroll-behavior:smooth}
  body{
    background:var(--bg); color:var(--ink); font:15px/1.65 var(--sans);
    min-height:100vh; overflow-x:hidden; -webkit-font-smoothing:antialiased;
    background-image:
      radial-gradient(1000px 620px at 82% 4%, rgba(123,92,255,.24), transparent 62%),
      radial-gradient(900px 620px at 6% 18%, rgba(63,208,255,.17), transparent 62%),
      radial-gradient(800px 540px at 50% 105%, rgba(99,240,214,.09), transparent 60%);
    background-attachment:fixed;
  }
  a{color:inherit}
  .wrap{width:min(1160px,92vw);margin:0 auto}
  /* ---------- top bar ---------- */
  header.top{position:sticky;top:0;z-index:30;backdrop-filter:blur(16px);
    background:rgba(5,6,12,.72);border-bottom:1px solid rgba(255,255,255,.06)}
  .bar{display:flex;align-items:center;gap:18px;min-height:68px;flex-wrap:wrap;padding:10px 0}
  .brand{display:flex;align-items:center;gap:11px;text-decoration:none;margin-right:auto}
  .mark{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;flex:none;
    font:700 15px/1 var(--sans);color:#04101f;background:linear-gradient(145deg,#63f0d6,#3fd0ff 45%,#7b5cff);
    box-shadow:0 8px 24px rgba(63,208,255,.32)}
  .brand b{display:block;font:500 22px/1 var(--serif);letter-spacing:.01em}
  .brand small{display:block;font:600 10px/1 var(--sans);letter-spacing:.22em;text-transform:uppercase;color:var(--muted);margin-top:4px}
  nav.links{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
  nav.links a{padding:8px 12px;border-radius:10px;color:#c7d5ea;text-decoration:none;font-size:13.5px;transition:.18s}
  nav.links a:hover{color:#fff;background:rgba(255,255,255,.06)}
  .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:11px 19px;border-radius:12px;
    text-decoration:none;font:600 13.5px/1 var(--sans);border:1px solid var(--line);
    background:rgba(255,255,255,.045);color:#eaf4ff;transition:.2s;white-space:nowrap;cursor:pointer}
  .btn:hover{border-color:rgba(120,220,255,.5);background:rgba(120,220,255,.1);transform:translateY(-1px)}
  .btn.pr{border:0;background:linear-gradient(135deg,#6fe6ff,#3b8dff 55%,#7b5cff);color:#04101f;
    box-shadow:0 12px 34px rgba(60,180,255,.3)}
  .btn.pr:hover{background:linear-gradient(135deg,#8feeff,#4f9bff 55%,#8d6dff);box-shadow:0 16px 44px rgba(90,150,255,.42)}
  .btn.sm{padding:9px 14px;font-size:12.5px}
  /* ---------- hero ---------- */
  .hero{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,.92fr);gap:40px;align-items:center;padding:64px 0 40px}
  .livepill{display:inline-flex;align-items:center;gap:9px;padding:7px 12px;border-radius:999px;
    border:1px solid rgba(63,208,255,.32);background:rgba(63,208,255,.08);color:#a9ecff;
    font:600 11.5px/1 var(--sans);letter-spacing:.14em;text-transform:uppercase}
  .pulse{width:8px;height:8px;border-radius:50%;background:var(--good);box-shadow:0 0 0 0 rgba(55,211,153,.5);animation:pulse 2s infinite}
  .pulse.bad{background:var(--bad);animation:none}
  @keyframes pulse{0%{box-shadow:0 0 0 0 rgba(55,211,153,.5)}70%{box-shadow:0 0 0 9px rgba(55,211,153,0)}100%{box-shadow:0 0 0 0 rgba(55,211,153,0)}}
  h1{font:400 clamp(38px,6.2vw,68px)/1.04 var(--serif);letter-spacing:-.02em;margin:20px 0 18px}
  h1 em{font-style:italic;background:linear-gradient(100deg,#7fe9ff,#7b5cff 78%);-webkit-background-clip:text;background-clip:text;color:transparent}
  .lead{color:#b7c7df;font-size:clamp(15px,1.7vw,17.5px);max-width:55ch}
  .cta{display:flex;gap:10px;flex-wrap:wrap;margin-top:26px}
  .under{margin-top:18px;color:var(--muted);font-size:12.5px;display:flex;gap:14px;flex-wrap:wrap}
  .under span{display:inline-flex;align-items:center;gap:6px}
  .under i{width:5px;height:5px;border-radius:50%;background:var(--mint);display:inline-block}
  /* hero visual */
  .pulse-card{position:relative;border:1px solid var(--line);border-radius:24px;padding:22px;
    background:linear-gradient(180deg,rgba(17,26,46,.9),rgba(7,11,21,.94));
    box-shadow:0 30px 80px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.05);overflow:hidden}
  .pulse-card::before{content:"";position:absolute;inset:-40% -20% auto;height:75%;
    background:radial-gradient(closest-side,rgba(63,208,255,.2),transparent 72%);pointer-events:none}
  .pc-top{display:flex;align-items:center;gap:10px;position:relative}
  .pc-top b{font:600 12px/1 var(--sans);letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
  .pc-top .chip{margin-left:auto}
  .chip{font:12px/1 var(--mono);color:var(--muted);border:1px solid var(--line);
    background:rgba(10,16,30,.8);padding:7px 10px;border-radius:999px;white-space:nowrap}
  .big-uptime{font:500 clamp(42px,6vw,58px)/1 var(--serif);letter-spacing:-.02em;margin:22px 0 4px;position:relative;color:#fff}
  .big-uptime small{font:500 13px/1 var(--sans);color:var(--muted);letter-spacing:.02em;margin-left:8px}
  .pc-sub{color:var(--muted);font-size:13px;position:relative}
  .mini-ring{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:22px;position:relative}
  .mini{border:1px solid var(--line);border-radius:14px;padding:12px;background:rgba(8,13,24,.7)}
  .mini .k{font:600 10.5px/1.3 var(--sans);letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
  .mini .v{font:600 20px/1.2 var(--serif);margin-top:6px;color:#fff}
  .pc-bot{display:flex;align-items:center;gap:9px;margin-top:16px;padding:11px 12px;border:1px solid var(--line);
    border-radius:12px;background:rgba(63,208,255,.05);font-size:12.5px;color:#bcd9ea;position:relative}
  .pc-bot .pulse{flex:none}
  /* ---------- sections ---------- */
  section{padding:46px 0 8px}
  .eyebrow{font:700 11px/1 var(--sans);letter-spacing:.2em;text-transform:uppercase;color:var(--cyan)}
  h2{font:400 clamp(26px,3.6vw,38px)/1.12 var(--serif);letter-spacing:-.01em;margin:12px 0 10px}
  .sub{color:var(--muted);max-width:62ch;font-size:14.5px}
  .grid{display:grid;gap:16px;margin-top:24px}
  .g4{grid-template-columns:repeat(4,minmax(0,1fr))}
  .g2{grid-template-columns:repeat(2,minmax(0,1fr))}
  .g3{grid-template-columns:repeat(3,minmax(0,1fr))}
  .card{border:1px solid var(--line);border-radius:18px;padding:20px;
    background:linear-gradient(180deg,rgba(15,23,41,.88),rgba(8,12,23,.94));
    box-shadow:0 16px 44px rgba(0,0,0,.3)}
  .card h3{font:600 15px/1.3 var(--sans);margin:0 0 6px}
  .muted{color:var(--muted)}
  .fine{font-size:12.5px}
  /* crew */
  .bot{display:flex;flex-direction:column;gap:12px;position:relative;overflow:hidden}
  .bot::after{content:"";position:absolute;inset:auto 0 0;height:2px;background:linear-gradient(90deg,var(--cyan),var(--violet));opacity:.6}
  .bothead{display:flex;align-items:center;gap:11px}
  .avatar{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none;
    font:700 15px/1 var(--sans);color:#bfe9ff;background:linear-gradient(145deg,#1f3154,#141d34);border:1px solid #2c4674}
  .bothead strong{display:block;font-size:14.5px;letter-spacing:.02em}
  .bothead .role{font-size:12px;color:var(--muted)}
  .state{margin-left:auto;font:600 11px/1 var(--sans);padding:5px 9px;border-radius:999px;border:1px solid;white-space:nowrap}
  .st-ok{color:#b6ffe2;background:rgba(55,211,153,.12);border-color:rgba(55,211,153,.35)}
  .st-info{color:#a9ebff;background:rgba(63,208,255,.12);border-color:rgba(63,208,255,.32)}
  .st-warn{color:#ffe6ad;background:rgba(255,200,87,.12);border-color:rgba(255,200,87,.34)}
  .st-bad{color:#ffc3cc;background:rgba(255,107,129,.12);border-color:rgba(255,107,129,.36)}
  .botline{font:13.5px/1.5 var(--mono);color:#dbe9ff}
  .botlane{font-size:12px;color:var(--muted);line-height:1.5}
  /* fixes + bars */
  .tl{display:flex;flex-direction:column;gap:2px;margin-top:10px}
  .tlitem{display:flex;gap:12px;padding:11px 0;border-bottom:1px solid rgba(120,170,255,.09)}
  .tlitem:last-child{border-bottom:0}
  .bullet{width:8px;height:8px;border-radius:50%;margin-top:6px;flex:none;background:var(--good);box-shadow:0 0 0 3px rgba(55,211,153,.14)}
  .bullet.bot{background:var(--violet);box-shadow:0 0 0 3px rgba(123,92,255,.18)}
  .tlitem .t{min-width:0}
  .tlitem strong{font-size:13.5px;font-weight:600;overflow-wrap:anywhere}
  .tlitem .meta{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
  .bars{display:grid;grid-template-columns:repeat(7,1fr);gap:9px;align-items:end;height:150px;margin-top:16px}
  .barcol{display:flex;flex-direction:column;align-items:center;gap:7px;height:100%;justify-content:flex-end}
  .barbox{width:100%;max-width:44px;border-radius:8px 8px 4px 4px;background:linear-gradient(180deg,var(--cyan),var(--violet));
    box-shadow:0 0 18px rgba(63,208,255,.18);min-height:5px}
  .lv0{height:5px;background:rgba(120,170,255,.16);box-shadow:none}
  .lv1{height:18%} .lv2{height:36%} .lv3{height:56%} .lv4{height:78%} .lv5{height:100%}
  .barcol span{font:11px/1 var(--mono);color:var(--muted)}
  .barnum{font:600 11px/1 var(--mono);color:#cfe4ff}
  /* checks */
  .checks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:22px}
  .chk{display:flex;align-items:flex-start;gap:11px;padding:13px 14px;border:1px solid var(--line);border-radius:14px;
    background:rgba(9,14,26,.68)}
  .chk .ico{width:20px;height:20px;border-radius:50%;display:grid;place-items:center;flex:none;margin-top:1px;
    font:700 11px/1 var(--sans);color:#052016;background:var(--good)}
  .chk.no .ico{background:var(--warn);color:#2a1e00}
  .chk strong{display:block;font-size:13.5px;font-weight:600}
  .chk .d{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
  /* cards for why */
  .why .card{padding:24px}
  .why .tag{display:inline-block;font:600 11px/1 var(--sans);letter-spacing:.12em;text-transform:uppercase;
    color:#a9ebff;padding:6px 9px;border-radius:8px;background:rgba(63,208,255,.1);border:1px solid rgba(63,208,255,.28)}
  .why h3{font:400 22px/1.22 var(--serif);margin:14px 0 9px}
  /* cta */
  .ctaband{margin:56px 0 26px;border:1px solid rgba(123,92,255,.4);border-radius:26px;padding:clamp(24px,4vw,44px);
    background:
      radial-gradient(600px 280px at 12% 0%,rgba(63,208,255,.16),transparent 65%),
      radial-gradient(600px 280px at 94% 100%,rgba(123,92,255,.2),transparent 65%),
      rgba(9,13,25,.86);
    display:flex;align-items:center;justify-content:space-between;gap:24px;flex-wrap:wrap}
  .ctaband h2{margin:0 0 8px;max-width:18ch}
  .foot{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;
    padding:22px 0 34px;color:var(--muted);font-size:12.5px;border-top:1px solid rgba(255,255,255,.07)}
  .foot a{color:#a9ebff;text-decoration:none}
  .foot a:hover{text-decoration:underline}
  .liveerr{display:none;margin:16px 0 0;padding:11px 14px;border-radius:12px;border:1px solid rgba(255,200,87,.35);
    background:rgba(255,200,87,.08);color:#ffe6ad;font-size:13px}
  .liveerr.on{display:block}
  .empty{padding:16px;border:1px dashed var(--line);border-radius:12px;color:var(--muted);font-size:13px;margin-top:10px}
  .last{font:12px/1.5 var(--mono);color:var(--muted);margin-top:14px}
  @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
  @media (max-width:980px){
    .hero{grid-template-columns:1fr;gap:28px;padding:40px 0 24px}
    .g4{grid-template-columns:repeat(2,minmax(0,1fr))}
    .g3{grid-template-columns:1fr}
  }
  @media (max-width:680px){
    nav.links a.opt{display:none}
    .g4,.g2,.checks{grid-template-columns:1fr}
    .mini-ring{grid-template-columns:repeat(3,minmax(0,1fr))}
    .mini{padding:10px}
    .mini .v{font-size:17px}
    .brand b{font-size:19px}
  }
</style>
</head>
<body>
<header class="top">
  <div class="wrap bar">
    <a class="brand" href="/live" aria-label="AURA Live home">
      <span class="mark">A</span>
      <span><b>AURA</b><small>Live · built in public</small></span>
    </a>
    <nav class="links" aria-label="Primary">
      <a href="#crew">Crew</a>
      <a href="#shipped">Shipped</a>
      <a href="#checks">Checks</a>
      <a class="opt" href="https://sourabh7300.github.io/aura/proof.html" target="_blank" rel="noopener">Proof</a>
      <a class="opt" href="https://github.com/sourabh7300/aura" target="_blank" rel="noopener">GitHub</a>
      <a class="btn pr sm" href="https://sourabh7300.github.io/aura/aura.html" target="_blank" rel="noopener">Open AURA</a>
    </nav>
  </div>
</header>

<main class="wrap">
  <section class="hero" aria-labelledby="heroTitle">
    <div>
      <span class="livepill"><span class="pulse" id="heroPulse" aria-hidden="true"></span>Live · public build log</span>
      <h1 id="heroTitle">The AI workspace that <em>runs itself.</em></h1>
      <p class="lead">
        AURA is a free AI workspace for students and makers. A four-bot crew sweeps it for bugs,
        ships verified fixes and signs a report every day. This page is its real pulse — nothing staged,
        no secrets shown.
      </p>
      <div class="cta">
        <a class="btn pr" href="https://sourabh7300.github.io/aura/aura.html" target="_blank" rel="noopener">Try AURA free</a>
        <a class="btn" href="https://github.com/sourabh7300/aura" target="_blank" rel="noopener">Read the code</a>
        <button class="btn" id="shareBtn" type="button">Share this page</button>
      </div>
      <div class="under">
        <span><i></i>Open source · MIT licence</span>
        <span><i></i>No ads, no paid wall</span>
        <span><i></i>Answers in English or Hinglish</span>
      </div>
      <div class="liveerr" id="liveErr" role="status">Live data paused — retrying in a few seconds.</div>
    </div>

    <div class="pulse-card" aria-label="Live pulse summary">
      <div class="pc-top">
        <span class="pulse" id="topPulse" aria-hidden="true"></span>
        <b>System pulse</b>
        <span class="chip" id="buildChip">build ${build || "—"}</span>
      </div>
      <div class="big-uptime"><span id="uptimeVal">—</span><small>uptime</small></div>
      <div class="pc-sub" id="startedLine">Reading the server clock…</div>
      <div class="mini-ring">
        <div class="mini"><div class="k">Lanes green</div><div class="v" id="lanesVal">—</div></div>
        <div class="mini"><div class="k">Fixed today</div><div class="v" id="fixedVal">—</div></div>
        <div class="mini"><div class="k">Open bugs</div><div class="v" id="openVal">—</div></div>
      </div>
      <div class="pc-bot"><span class="pulse" id="autoPulse" aria-hidden="true"></span><span id="autoLine">Loading autopilot state…</span></div>
    </div>
  </section>

  <section id="crew" aria-labelledby="crewTitle">
    <div class="eyebrow">The maintenance crew</div>
    <h2 id="crewTitle">Four bots keep the lights on.</h2>
    <p class="sub">Each card is a live row from the bot desk: what the bot is doing right now, read from real signals. No invented wins, no fake activity.</p>
    <div class="grid g4" id="crewGrid">
      <div class="card muted">Loading the crew…</div>
    </div>
  </section>

  <section id="shipped" aria-labelledby="shippedTitle">
    <div class="eyebrow">Ship log</div>
    <h2 id="shippedTitle">Fixed today. Shipped in public.</h2>
    <p class="sub">Every line is a real publish record or a journal entry written by the lane that ran. Days are UTC days.</p>
    <div class="grid g2">
      <div class="card">
        <h3>Today's fixes</h3>
        <div class="tl" id="fixList"><div class="empty">Loading today's fixes…</div></div>
      </div>
      <div class="card">
        <h3>7-day ship pulse</h3>
        <div class="bars" id="bars" aria-label="Publishes in the last seven days"></div>
        <div class="last" id="barsNote">Reading publish records…</div>
      </div>
    </div>
  </section>

  <section id="checks" aria-labelledby="checksTitle">
    <div class="eyebrow">Live checks</div>
    <h2 id="checksTitle">It proves its own lanes.</h2>
    <p class="sub">These checks read this running service directly: boot, build match, key bank count, search, vision, accounts, push, reserve brain and autopilot. Counts and presence only — never a key.</p>
    <div class="checks" id="checkList">
      <div class="chk"><span class="muted">Loading lane checks…</span></div>
    </div>
    <div class="last" id="lastLine"></div>
  </section>

  <section class="why" aria-labelledby="whyTitle">
    <div class="eyebrow">Why it is different</div>
    <h2 id="whyTitle">Most assistants hide how they work. AURA shows it.</h2>
    <div class="grid g3">
      <div class="card">
        <span class="tag">Real tools on your device</span>
        <h3>Spreadsheets and study tools, no key needed.</h3>
        <p class="muted">Reads Excel and CSV files in the browser, plus offline notes, tasks, flashcards, calculator and Social Radar. Your files stay on your device.</p>
      </div>
      <div class="card">
        <span class="tag">Shows its work</span>
        <h3>Fact rules, source stamps and proof in numbers.</h3>
        <p class="muted">AURA refuses invented names and rosters, checks its own live model names and keeps a public proof page. Honesty is a feature, not a footer.</p>
      </div>
      <div class="card">
        <span class="tag">Runs itself in public</span>
        <h3>A crew fixes it while you sleep.</h3>
        <p class="muted">ERLANG sweeps, ARTHUR builds verified fixes, PHOENIX stamps knowledge and KRATOS signs the daily report. This page shows the real board.</p>
      </div>
    </div>
  </section>

  <div class="ctaband">
    <div>
      <h2>Open it. It is free.</h2>
      <p class="muted">No account needed to start. Works on laptop, tablet and phone. Open source under MIT.</p>
    </div>
    <div class="cta">
      <a class="btn pr" href="https://sourabh7300.github.io/aura/aura.html" target="_blank" rel="noopener">Open AURA now</a>
      <a class="btn" href="https://github.com/sourabh7300/aura" target="_blank" rel="noopener">Star on GitHub</a>
    </div>
  </div>

  <footer class="foot">
    <span>Built by Sourabh Singh · <a href="https://github.com/sourabh7300/aura" target="_blank" rel="noopener">github.com/sourabh7300/aura</a></span>
    <span>
      <a href="https://sourabh7300.github.io/aura/" target="_blank" rel="noopener">Home</a> ·
      <a href="https://sourabh7300.github.io/aura/proof.html" target="_blank" rel="noopener">Proof</a> ·
      <a href="/health" target="_blank" rel="noopener">/health</a>
    </span>
  </footer>
</main>

<script nonce="${n}">
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  function esc(s){
    return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;")
      .replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  }
  function uptime(sec){
    sec = Number(sec) || 0;
    var d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
    if(d) return d + "d " + h + "h";
    if(h) return h + "h " + m + "m";
    return m + "m";
  }
  function ago(v){
    var t = typeof v === "number" ? v : Date.parse(v);
    if(!t) return "—";
    var s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if(s < 60) return s + "s ago";
    if(s < 3600) return Math.round(s / 60) + "m ago";
    if(s < 86400) return Math.round(s / 3600) + "h ago";
    return Math.round(s / 86400) + "d ago";
  }
  function stateClass(state){
    if(state === "healthy") return "st-ok";
    if(state === "blocked" || state === "off") return "st-warn";
    return "st-info";
  }
  function render(d){
    var live = !!d.ok;
    var fixCount = (d.fixes || []).length;
    var open = (d.counts && d.counts.open) || 0;
    $("heroPulse").className = "pulse" + (live ? "" : " bad");
    $("topPulse").className = "pulse" + (live ? "" : " bad");
    $("uptimeVal").textContent = uptime(d.uptime);
    $("startedLine").textContent = "Up since " + (d.started ? new Date(d.started).toUTCString().replace(" GMT", " UTC") : "—") +
      (d.crashes ? " · " + d.crashes + " crash(es) this boot" : " · no crashes this boot");
    $("buildChip").textContent = "build " + (d.build || "—");
    $("lanesVal").textContent = (d.lanesGreen == null ? "—" : d.lanesGreen) + "/" + (d.lanesTotal == null ? "—" : d.lanesTotal);
    $("fixedVal").textContent = String(fixCount);
    $("openVal").textContent = String(open);

    var auto = d.autopilot || {};
    $("autoPulse").className = "pulse" + (auto.enabled ? "" : " bad");
    $("autoLine").textContent = !auto.loaded ? "Autopilot state is not loaded yet."
      : (auto.enabled ? "Autopilot is on · cycle " + (d.cyclesToday || 0) + "/" + (d.budget || 0) + " today" + (auto.paused ? " · paused: " + auto.paused : "")
        : "Autopilot is off right now.");

    var bots = d.bots || [];
    $("crewGrid").innerHTML = bots.length ? bots.map(function(b){
      return '<div class="card bot">' +
        '<div class="bothead"><span class="avatar">' + esc(b.glyph || String(b.name || "?").slice(0,1)) + '</span>' +
        '<div><strong>' + esc(b.name) + '</strong><div class="role">' + esc(b.role || "") + '</div></div>' +
        '<span class="state ' + stateClass(b.state) + '">' + esc(b.state || "unknown") + '</span></div>' +
        '<div class="botline">' + esc(b.line || "—") + '</div>' +
        '<div class="botlane">' + esc(b.lane || "") + '</div>' +
      '</div>';
    }).join("") : '<div class="card muted">The crew has not reported yet.</div>';

    var fixes = d.fixes || [];
    $("fixList").innerHTML = fixes.length ? fixes.slice(0, 10).map(function(f){
      return '<div class="tlitem"><span class="bullet' + (f.source === "bot" ? " bot" : "") + '"></span>' +
        '<div class="t"><strong>' + esc(f.what || "maintenance") + '</strong>' +
        '<div class="meta">' + esc(f.result || "ok") + ' · ' + esc(f.bot || "bot") + ' · ' + esc(ago(f.at)) + '</div></div></div>';
    }).join("") : '<div class="empty">Nothing shipped yet today. The 7-day pulse is on the right — the crew runs on UTC days.</div>';

    var bars = d.bars || [];
    var max = 1, total = 0;
    bars.forEach(function(b){ if(b.count > max) max = b.count; total += b.count || 0; });
    $("bars").innerHTML = bars.map(function(b){
      var lv = !b.count ? 0 : Math.min(5, 1 + Math.round((b.count / max) * 4));
      return '<div class="barcol" title="' + esc((b.day || "") + " · " + (b.count || 0) + " publish(es)") + '">' +
        '<span class="barnum">' + esc(String(b.count || 0)) + '</span>' +
        '<div class="barbox lv' + lv + '"></div>' +
        '<span>' + esc(b.label || "") + '</span></div>';
    }).join("");
    $("barsNote").textContent = total ? (total + " publish(es) in the last 7 days · " + (d.progress ? d.progress.done + "/" + d.progress.total + " missions shipped" : "")) : "No publishes in the last 7 days.";

    var lanes = d.lanes || [];
    $("checkList").innerHTML = lanes.length ? lanes.map(function(c){
      var good = !!c.ok;
      return '<div class="chk' + (good ? "" : " no") + '">' +
        '<span class="ico" aria-hidden="true">' + (good ? "✓" : "!") + '</span>' +
        '<div><strong>' + esc(c.name || c.id) + '</strong><div class="d">' + esc(c.detail || "") + '</div></div></div>';
    }).join("") : '<div class="chk"><span class="muted">No lane checks reported.</span></div>';
    $("lastLine").textContent = "Read from the live service at " + new Date(d.at || Date.now()).toUTCString().replace(" GMT", " UTC") + " · refreshes every 20s";
    $("liveErr").className = "liveerr";
  }
  function load(){
    return fetch("/api/live", { credentials: "omit", cache: "no-store" })
      .then(function(r){
        if(!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(render)
      .catch(function(){
        $("liveErr").className = "liveerr on";
      });
  }
  var shareBtn = $("shareBtn");
  if(shareBtn){
    shareBtn.addEventListener("click", function(){
      var url = location.href;
      var done = function(){ shareBtn.textContent = "Link copied"; setTimeout(function(){ shareBtn.textContent = "Share this page"; }, 2200); };
      if(navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(url).then(done, function(){
          if(navigator.share) navigator.share({ title: "AURA Live", url: url }).catch(function(){});
        });
      } else if(navigator.share){
        navigator.share({ title: "AURA Live", url: url }).catch(function(){});
      }
    });
  }
  load();
  setInterval(function(){ if(document.visibilityState === "visible") load(); }, 20000);
})();
</script>
</body>
</html>`;
}

function create(opts) {
  const o = opts || {};
  const express = require("express");
  const router = express.Router();
  const buildOf = typeof o.build === "function" ? o.build : () => o.build || "";
  const readData = typeof o.data === "function" ? o.data : async () => ({});

  function harden(res, nonceValue) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Content-Security-Policy",
      "default-src 'none'; script-src 'nonce-" + nonceValue + "'; style-src 'nonce-" + nonceValue + "'; " +
      "img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  }

  router.get("/live", (req, res) => {
    const nonceValue = nonce();
    harden(res, nonceValue);
    res.type("html").send(page({ nonce: nonceValue, build: buildOf() }));
  });

  router.get("/api/live", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      const data = await readData();
      res.json(Object.assign({ ok: true, at: Date.now() }, data || {}));
    } catch (e) {
      res.status(500).json({ ok: false, error: "Live data is not available right now." });
    }
  });

  return { router, page };
}

module.exports = { create, page, esc };
